package service

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
)

type GatewayUsers interface {
	// GatewayUser 按网关 ID 查找或创建创作身份，不按用户名合并账户。
	GatewayUser(ctx context.Context, id uint64, name, role string) (*model.User, error)
}

type GatewayAuth struct {
	origin string
	key    []byte
	users  GatewayUsers
	client http.Client
}

type gatewayClaims struct {
	jwt.RegisteredClaims
	LocalID   uint64 `json:"user_id"`
	GatewayID uint64 `json:"gateway_id"`
	Role      string `json:"role"`
	Session   string `json:"session"`
}

type gatewayIdentity struct {
	ID       uint64 `json:"id"`
	Username string `json:"username"`
	Role     int    `json:"role"`
}

// NewGatewayAuth 只允许向固定的受信源发送凭证；本机开发可用 HTTP。
func NewGatewayAuth(origin, secret string, users GatewayUsers) (*GatewayAuth, error) {
	u, err := url.Parse(origin)
	if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") || secret == "" || (u.Scheme != "https" && !(u.Scheme == "http" && (u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1" || u.Hostname() == "::1"))) {
		return nil, errors.New("invalid OMWAI_GATEWAY_URL or missing JWT secret")
	}
	return &GatewayAuth{origin: u.Scheme + "://" + u.Host, key: []byte(secret + ":omwai-app"), users: users, client: http.Client{Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}, nil
}

// request 不转发浏览器 Cookie，也不向客户端泄露上游错误内容。
func (g *GatewayAuth) request(ctx context.Context, path, token string, body io.Reader, out any) error {
	method := http.MethodGet
	if body != nil {
		method = http.MethodPost
	}
	req, err := http.NewRequestWithContext(ctx, method, g.origin+"/api/"+path, body)
	if err != nil {
		return errcode.ErrInternal
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := g.client.Do(req)
	if err != nil {
		return errcode.ErrInternal
	}
	defer resp.Body.Close()
	switch resp.StatusCode {
	case 429:
		return errcode.ErrPasswordTooFrequent
	case 400, 401, 403:
		return gatewayRejection(path, "")
	case 200:
	default:
		return errcode.ErrInternal
	}
	envelope := struct {
		Success bool `json:"success"`
		Message string `json:"message"`
		Data    any  `json:"data"`
	}{Data: out}
	if json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&envelope) != nil {
		return errcode.ErrInternal
	}
	if !envelope.Success {
		return gatewayRejection(path, envelope.Message)
	}
	return nil
}

// identify 每次回查网关，禁止缓存的本地管理员角色覆盖网关降权。
func (g *GatewayAuth) identify(ctx context.Context, token string) (gatewayIdentity, string, error) {
	var me gatewayIdentity
	if err := g.request(ctx, "app/me", token, nil, &me); err != nil {
		return me, "", err
	}
	role := map[int]string{1: model.RoleUser, 10: model.RoleAdmin, 100: model.RoleSuperAdmin}[me.Role]
	if role == "" || me.ID == 0 || strings.TrimSpace(me.Username) == "" {
		return me, "", errcode.ErrUnauthorized
	}
	return me, role, nil
}

// Login 用一次性授权码换取仅能访问应用接口的会话，不接受前端提交的用户 ID 或角色。
func (g *GatewayAuth) Login(ctx context.Context, code, verifier string) (*model.LoginView, error) {
	data, err := json.Marshal(map[string]string{"code": code, "verifier": verifier})
	if err != nil {
		return nil, errcode.ErrInternal
	}
	var session struct {
		Token    string `json:"token"`
		ExpireAt int64  `json:"expire_at"`
	}
	if err = g.request(ctx, "app/exchange", "", bytes.NewReader(data), &session); err != nil {
		return nil, err
	}
	if session.Token == "" || session.ExpireAt <= time.Now().Unix() {
		return nil, errcode.ErrUnauthorized
	}
	me, role, err := g.identify(ctx, session.Token)
	if err != nil {
		return nil, err
	}
	u, err := g.users.GatewayUser(ctx, me.ID, me.Username, role)
	if err != nil {
		return nil, err
	}
	if u.Status != model.UserStatusActive || u.Role != role {
		return nil, errcode.ErrUnauthorized
	}
	claims := gatewayClaims{RegisteredClaims: jwt.RegisteredClaims{Issuer: g.origin, ExpiresAt: jwt.NewNumericDate(time.Unix(session.ExpireAt, 0))}, LocalID: u.ID, GatewayID: me.ID, Role: role, Session: session.Token}
	token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(g.key)
	if err != nil {
		return nil, errcode.ErrInternal
	}
	return &model.LoginView{Token: token, ExpireAt: session.ExpireAt, Role: role}, nil
}

// Authenticate 校验专用签名和网关会话，角色变化时要求重新登录。
func (g *GatewayAuth) Authenticate(ctx context.Context, raw string) (*model.User, error) {
	var claims gatewayClaims
	_, err := jwt.ParseWithClaims(raw, &claims, func(*jwt.Token) (any, error) { return g.key, nil }, jwt.WithValidMethods([]string{"HS256"}), jwt.WithIssuer(g.origin), jwt.WithExpirationRequired())
	if err != nil || claims.Session == "" || claims.LocalID == 0 {
		return nil, errcode.ErrUnauthorized
	}
	me, role, err := g.identify(ctx, claims.Session)
	if err != nil {
		return nil, err
	}
	if claims.GatewayID != me.ID || claims.Role != role {
		return nil, errcode.ErrUnauthorized
	}
	return &model.User{BaseModel: model.BaseModel{ID: claims.LocalID}, Username: me.Username, Role: role, GatewayUserID: &me.ID}, nil
}
