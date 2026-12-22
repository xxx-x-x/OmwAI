package llmgateway

import (
	"context"
	"crypto/sha256"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"

	"github.com/google/uuid"

	"video-canvas/internal/provider/netguard"
)

const relayChannel = "omwai_gateway"

type relayJobKey struct{}

// WithRelayJob 标识可重投的队列任务。相同任务的同一请求只允许网关受理一次，改写提示词则是新调用。
func WithRelayJob(ctx context.Context, kind string, id uint64) context.Context {
	return context.WithValue(ctx, relayJobKey{}, fmt.Sprintf("canvas:%s:%d:", kind, id))
}

func relayKey(ctx context.Context, body []byte) string {
	if scope, ok := ctx.Value(relayJobKey{}).(string); ok {
		return fmt.Sprintf("%s%x", scope, sha256.Sum256(body))
	}
	return "canvas:text:" + uuid.NewString()
}

func relayLoopback(u *url.URL) bool {
	return u.Hostname() == "localhost" || net.ParseIP(u.Hostname()).IsLoopback()
}

// 快照可能从数据库恢复，不能仅凭渠道名把服务密钥交给快照里的地址。
func validateRelay(tg Target, base *url.URL) error {
	origin := strings.TrimSuffix(os.Getenv("OMWAI_GATEWAY_URL"), "/")
	user := tg.Headers["X-Omwai-User"]
	uid, err := strconv.ParseUint(user, 10, 64)
	if err != nil || uid == 0 || origin != base.Scheme+"://"+base.Host ||
		(base.Scheme != "https" && !relayLoopback(base)) || tg.BaseURL != origin+"/api/app/relay" ||
		normalizePathPrefix(tg.PathPrefix) != defaultPathPrefix || (tg.Format != "" && tg.Format != FormatOpenAI) {
		return fmt.Errorf("%w: 网关文本请求配置无效", ErrInvalidTarget)
	}
	return nil
}

// 回环仅供显式配置的开发网关使用。独立连接池避免普通渠道复用放行过的连接。
func (g *Gateway) localRelayTransport() *http.Transport {
	g.tmu.Lock()
	defer g.tmu.Unlock()
	if g.localRelay == nil {
		cfg := &netguard.Config{Dial: g.opts.Dial, IPAllowed: net.IP.IsLoopback}
		cfg.ApplyDefaults()
		g.localRelay = netguard.NewTransport(cfg)
	}
	return g.localRelay
}
