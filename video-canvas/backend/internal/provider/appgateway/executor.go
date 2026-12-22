// Package appgateway 通过宿主提供的用户中继调用 OmwAI 网关，不持有网关凭据。
package appgateway

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"video-canvas/internal/provider"
	"video-canvas/internal/provider/netguard"
)

// Client 负责按本地用户鉴权并转发相对路径；响应体由执行器关闭。
type Client interface {
	Relay(ctx context.Context, localUserID uint64, req *http.Request) (*http.Response, error)
}

type executor struct {
	client    Client
	assets    provider.AssetStore
	saver     provider.AssetSaver
	downloads *http.Client
}

// New 创建网关执行器。外部产物下载独立走宿主网络防护，不经过鉴权中继。
func New(client Client, assets provider.AssetStore, saver provider.AssetSaver) provider.Executor {
	cfg := &netguard.Config{}
	cfg.ApplyDefaults()
	downloads := netguard.NewClient(netguard.NewTransport(cfg), nil, cfg.MaxRedirects)
	downloads.Timeout = 15 * time.Minute
	return &executor{client: client, assets: assets, saver: saver, downloads: downloads}
}

func invalid(msg string) error { return &provider.Error{Class: provider.ClassTerminal, Message: msg} }
func interrupted(submit bool) error {
	if submit {
		return &provider.Error{Class: provider.ClassSubmitUnknown, Code: string(provider.ClassSubmitUnknown), Message: "网关提交结果未知，请核对计费"}
	}
	return &provider.Error{Class: provider.ClassRetryable, Message: "读取网关结果失败"}
}

func resolve(s *provider.Snapshot, t provider.TaskRef) (provider.TaskRef, error) {
	if s == nil || s.Channel.Key != "omwai_gateway" || t.ID == 0 {
		return t, invalid("网关任务快照或任务编号无效")
	}
	if t.UserID == 0 {
		raw, _ := s.Channel.Settings["user_id"].(string)
		id, err := strconv.ParseUint(raw, 10, 64)
		if err != nil || id == 0 {
			return t, invalid("缺少网关任务用户")
		}
		t.UserID = id
	}
	return t, nil
}

func (e *executor) Submit(ctx context.Context, s *provider.Snapshot, in provider.SubmitInput) (*provider.SubmitResult, error) {
	task, err := resolve(s, in.Task)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(s.Model.UpstreamModel) == "" {
		return nil, invalid("未指定网关模型")
	}
	if len(s.RequiredFiledImageIDs) > 0 {
		return nil, &provider.Error{Class: provider.ClassTerminal, Code: provider.CodeFiledImageUnavailable, Message: "网关不支持备案图片引用"}
	}
	in.Task = task
	req, err := e.request(ctx, s.Model, in)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Idempotency-Key", "video-canvas-task-"+strconv.FormatUint(task.ID, 10))
	resp, err := e.send(ctx, task.UserID, req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if s.Model.Kind == "video" {
		return videoCreated(resp)
	}
	var outputs []provider.Output
	switch s.Model.Kind {
	case "text":
		outputs, err = textOutputs(resp)
	case "image":
		outputs, err = e.imageOutputs(ctx, task, resp)
	case "audio":
		outputs, err = e.binary(ctx, task, "audio", resp)
	}
	if err != nil {
		return nil, err
	}
	return &provider.SubmitResult{Immediate: &provider.QueryResult{Status: provider.StatusSucceeded, Outputs: outputs}}, nil
}

func (e *executor) Cancel(context.Context, *provider.Snapshot, provider.TaskRef) error {
	return provider.ErrCancelUnsupported
}

// 中继及存储错误可能包含凭据、签名 URL 或原始响应，不保留原文或错误链。
func (e *executor) send(ctx context.Context, uid uint64, req *http.Request) (*http.Response, error) {
	if e.client == nil {
		return nil, invalid("网关客户端未配置")
	}
	post := req.Method == http.MethodPost
	resp, err := e.client.Relay(ctx, uid, req)
	if err != nil || resp == nil {
		if resp != nil && resp.Body != nil {
			_ = resp.Body.Close()
		}
		return nil, interrupted(post)
	}
	if resp.Body == nil {
		resp.Body = http.NoBody
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		defer resp.Body.Close()
		// 提交键已被网关占用，重试只会收到 409，且无法确认是否产生费用。
		if post && (resp.StatusCode == http.StatusConflict || resp.StatusCode == http.StatusRequestTimeout || resp.StatusCode >= 500) {
			return nil, interrupted(true)
		}
		var body struct {
			Error json.RawMessage `json:"error"`
		}
		_ = json.NewDecoder(io.LimitReader(resp.Body, 64<<10)).Decode(&body)
		failure := statusError(resp.StatusCode, body.Error)
		if post && failure.Class == provider.ClassRetryable {
			failure.Class = provider.ClassTerminal
		}
		return nil, failure
	}
	return resp, nil
}

func statusError(status int, raw json.RawMessage) *provider.Error {
	var detail struct {
		Code string `json:"code"`
		Type string `json:"type"`
	}
	_ = json.Unmarshal(raw, &detail)
	class := provider.ClassTerminal
	switch {
	case status == 402 || detail.Code == "insufficient_quota" || detail.Code == "insufficient_balance" || detail.Type == "insufficient_quota":
		class = provider.ClassProviderBalance
	case detail.Code == "content_policy_violation" || detail.Code == "moderation_blocked" || detail.Code == "content_filter":
		class = provider.ClassModeration
	case status == 429 || status == 408 || status >= 500:
		class = provider.ClassRetryable
	}
	code := "gateway_error"
	if status > 0 {
		code = "http_" + strconv.Itoa(status)
	}
	return &provider.Error{Class: class, Code: code, Message: "网关请求未成功"}
}

func decode(resp *http.Response, dst any, limit int64, submit bool) error {
	b, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil {
		return interrupted(submit)
	}
	if int64(len(b)) > limit || json.Unmarshal(b, dst) != nil {
		return invalid("网关响应过大或格式无效")
	}
	return nil
}

func allowedURL(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && netguard.CheckURLScheme(u.Scheme, u.Hostname(), u.User != nil) == nil
}

func blocked() error {
	return &provider.Error{Class: provider.ClassTerminal, Code: provider.CodeSSRFBlocked, Message: "产物地址不允许访问"}
}

func (e *executor) Download(ctx context.Context, s *provider.Snapshot, raw string) (*provider.Download, error) {
	if s == nil || s.Channel.Key != "omwai_gateway" || !allowedURL(raw) {
		return nil, blocked()
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, raw, nil)
	if err != nil {
		return nil, blocked()
	}
	resp, err := e.downloads.Do(req)
	if err != nil {
		if netguard.IsGuardError(err) {
			return nil, blocked()
		}
		return nil, interrupted(false)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		_ = resp.Body.Close()
		return nil, statusError(resp.StatusCode, nil)
	}
	return &provider.Download{Body: resp.Body, ContentType: resp.Header.Get("Content-Type"), Size: resp.ContentLength}, nil
}
