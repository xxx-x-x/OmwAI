package service

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"path"
	"strconv"
	"strings"
	"time"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/logger"
	"video-canvas/internal/provider"
	"video-canvas/internal/provider/modelcfg"
)

const gatewayChannel = "omwai_gateway"

type GatewayDirectory interface {
	// GetByID 由创作身份解析网关账号，不信任浏览器传来的用户标头。
	GetByID(context.Context, uint64) (*model.User, error)
}

type GatewayPlatform struct {
	origin, secret string
	users          GatewayDirectory
	client         http.Client
	settings       *SettingsService
}

type gatewayModel struct {
	provider.ModelInfo
	Upstream   string `json:"upstream_model"`
	Enabled    bool   `json:"-"`
	Sort       int    `json:"-"`
	Overridden bool   `json:"-"`
}

// NewGatewayPlatform 只向已经过 SSO 配置校验的固定源发送服务凭证。
func NewGatewayPlatform(auth *GatewayAuth, secret string, users GatewayDirectory) (*GatewayPlatform, error) {
	if auth == nil || len(secret) < 32 || strings.ContainsAny(secret, " \r\n\t") {
		return nil, errors.New("OMWAI_SERVICE_SECRET requires a configured gateway and at least 32 non-whitespace bytes")
	}
	return &GatewayPlatform{origin: auth.origin, secret: secret, users: users, client: http.Client{CheckRedirect: auth.client.CheckRedirect}}, nil
}

func (g *GatewayPlatform) identity(ctx context.Context, local uint64) (string, error) {
	if local == 0 {
		return "", errcode.ErrUnauthorized
	}
	u, err := g.users.GetByID(ctx, local)
	if err != nil {
		return "", err
	}
	if u == nil || u.ID != local || u.GatewayUserID == nil || *u.GatewayUserID == 0 || u.Status != model.UserStatusActive {
		return "", errcode.ErrUnauthorized
	}
	return strconv.FormatUint(*u.GatewayUserID, 10), nil
}

func (g *GatewayPlatform) send(req *http.Request, id string) (*http.Response, error) {
	req.Header.Set("X-Omwai-User", id)
	req.Header.Set("Authorization", "Bearer "+g.secret)
	return g.client.Do(req)
}

// Relay 只允许任务执行器请求网关的标准转发路径；不跟随携带服务凭证的重定向。
func (g *GatewayPlatform) Relay(ctx context.Context, local uint64, req *http.Request) (*http.Response, error) {
	u := req.URL
	if u == nil || u.IsAbs() || u.Host != "" || !strings.HasPrefix(u.Path, "/v1/") || path.Clean(u.Path) != u.Path || strings.ContainsAny(u.Path, "\\%") {
		return nil, errcode.ErrInvalidParams
	}
	if req.Method == http.MethodPost && req.Header.Get("Idempotency-Key") == "" {
		return nil, errcode.ErrInvalidParams
	}
	id, err := g.identity(ctx, local)
	if err != nil {
		return nil, err
	}
	target, err := url.Parse(g.origin + "/api/app/relay" + u.EscapedPath())
	if err != nil {
		return nil, errcode.ErrInvalidParams
	}
	target.RawQuery = u.RawQuery
	out := req.Clone(ctx)
	out.GetBody = nil
	out.URL = target
	out.Host = target.Host
	out.RequestURI = ""
	return g.send(out, id)
}

// Get 仅供文本流客户端按固定的渠道标识取密钥，密钥不写入模型快照。
func (g *GatewayPlatform) Get(_ context.Context, name string) (string, error) {
	if name != model.ChannelSecretName(gatewayChannel) {
		return "", provider.ErrModelUnavailable
	}
	return g.secret, nil
}

func (g *GatewayPlatform) api(ctx context.Context, endpoint string, body any, out any) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	id, err := g.identity(ctx, logger.UserID(ctx))
	if err != nil {
		return "", err
	}
	method := http.MethodGet
	var reader io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return "", errcode.ErrInvalidParams
		}
		reader = bytes.NewReader(b)
		method = http.MethodPost
	}
	req, err := http.NewRequestWithContext(ctx, method, g.origin+"/api/app/"+endpoint, reader)
	if err != nil {
		return "", errcode.ErrInternal
	}
	if reader != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := g.send(req, id)
	if err != nil {
		return "", errcode.ErrInternal
	}
	defer resp.Body.Close()
	switch resp.StatusCode {
	case 200:
	case 400, 422:
		return "", errcode.ErrInvalidParams
	case 404:
		return "", errcode.ErrModelUnavailable
	case 403:
		return "", errcode.ErrForbidden
	default:
		return "", errcode.ErrInternal
	}
	var envelope struct {
		Success bool            `json:"success"`
		Data    json.RawMessage `json:"data"`
	}
	if json.NewDecoder(io.LimitReader(resp.Body, 16<<20)).Decode(&envelope) != nil || !envelope.Success || string(envelope.Data) == "null" || json.Unmarshal(envelope.Data, out) != nil {
		return "", errcode.ErrInternal
	}
	return id, nil
}

// ListModels 按用户实时读取网关目录，禁止跨组共享模型列表或回退本地渠道。
func (g *GatewayPlatform) ListModels(ctx context.Context, kind string) ([]provider.ModelInfo, error) {
	rows, err := g.AdminModels(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]provider.ModelInfo, 0, len(rows))
	for _, row := range rows {
		if row.Enabled && (kind == "" || row.Kind == kind) {
			out = append(out, row.ModelInfo)
		}
	}
	return out, nil
}

// Snapshot 重新检查可用性。公开报价供展示，执行快照不携带本地计费规则。
func (g *GatewayPlatform) Snapshot(ctx context.Context, key string) (*provider.Snapshot, error) {
	rows, id, err := g.modelDirectory(ctx)
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		if row.Key != key || !row.Enabled {
			continue
		}
		return &provider.Snapshot{
			Model:   provider.ModelSnapshot{Key: key, Kind: row.Kind, Label: row.Label, UpstreamModel: row.Upstream, Capabilities: row.Capabilities, PathPrefix: "/v1", Deadline: modelcfg.Duration(30 * time.Minute)},
			Channel: provider.ChannelSnapshot{Key: gatewayChannel, BaseURL: g.origin + "/api/app/relay", Headers: map[string]string{"X-Omwai-User": id}, Settings: map[string]any{"user_id": strconv.FormatUint(logger.UserID(ctx), 10)}},
		}, nil
	}
	return nil, provider.ErrModelUnavailable
}

// Estimate 只对当前账号真实可用的模型报价，未知价格不当作免费。
func (g *GatewayPlatform) Estimate(ctx context.Context, key string, input map[string]any) (int, error) {
	snap, err := g.Snapshot(ctx, key)
	if errors.Is(err, provider.ErrModelUnavailable) {
		return 0, errcode.ErrModelUnavailable
	}
	if err != nil {
		return 0, err
	}
	// 报价与实际生成使用同样的开放参数和默认值，不把草稿正文或素材 ID 发送给报价接口。
	spec, issues := modelcfg.EstimateParams(snap.Model.Capabilities, input)
	if len(issues) != 0 {
		return 0, errcode.ErrInvalidParams
	}
	var result struct {
		Credits *int `json:"credits"`
	}
	_, err = g.api(ctx, "estimate", map[string]any{"model": snap.Model.UpstreamModel, "kind": snap.Model.Kind, "input": spec}, &result)
	if err != nil {
		return 0, err
	}
	if result.Credits == nil || *result.Credits < 0 {
		return 0, errcode.ErrInvalidParams
	}
	return *result.Credits, nil
}

// Balance 返回网关账户原始额度，不访问本地积分账户。
func (g *GatewayPlatform) Balance(ctx context.Context) (*model.CreditView, error) {
	var out model.CreditView
	_, err := g.api(ctx, "balance", nil, &out)
	return &out, err
}

// Usage 仅读取当前用户的网关流水。
func (g *GatewayPlatform) Usage(ctx context.Context, q model.MeLedgerReq) (*model.MeLedgerPage, error) {
	params := url.Values{}
	if q.Type != "" {
		params.Set("type", q.Type)
	}
	if q.Page != nil {
		params.Set("page", strconv.Itoa(*q.Page))
	}
	if q.PageSize != nil {
		params.Set("page_size", strconv.Itoa(*q.PageSize))
	}
	var out model.MeLedgerPage
	_, err := g.api(ctx, "usage?"+params.Encode(), nil, &out)
	return &out, err
}
