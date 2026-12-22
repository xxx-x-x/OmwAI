package llmgateway_test

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"video-canvas/internal/llmgateway"
	"video-canvas/internal/provider/netguard"
)

func relayTarget(t *testing.T, up *upstream) llmgateway.Target {
	t.Helper()
	t.Setenv("OMWAI_GATEWAY_URL", up.srv.URL+"/")
	tg := target(up)
	tg.ChannelKey = "omwai_gateway"
	tg.BaseURL += "/api/app/relay"
	tg.PathPrefix = "/v1"
	tg.Headers = map[string]string{"X-Omwai-User": "93", "Idempotency-Key": "forged", "X-Omwai-Group": "forged"}
	return tg
}

func TestRelayStreamAndAgentProxy(t *testing.T) {
	up := newUpstream(t, func(w http.ResponseWriter, r *http.Request, _ []byte) {
		if r.Header.Get("Accept") != "text/event-stream" {
			t.Error("未声明流式响应")
		}
		sse(w, chunk(`{"content":"ok"}`, "stop"), "[DONE]")
	})
	tg := relayTarget(t, up)
	g := llmgateway.New(llmgateway.Options{})
	keys := map[string]bool{}
	for _, ctx := range []context.Context{t.Context(), t.Context(), llmgateway.WithRelayJob(t.Context(), "trial", 1), llmgateway.WithRelayJob(t.Context(), "split", 1)} {
		res, err := g.Stream(ctx, tg, llmgateway.Request{Messages: []llmgateway.Message{userMsg("hi")}}, func(llmgateway.Event) {})
		if err != nil || res.Text != "ok" {
			t.Fatal(err)
		}
	}
	var stream strings.Builder
	_, err := g.StreamRaw(t.Context(), tg, []byte(`{"model":"client","messages":[{"role":"user","content":"hi"}]}`), llmgateway.RawLimits{}, func(llmgateway.Event) {}, func(line []byte) { stream.Write(line) })
	if err != nil || !strings.Contains(stream.String(), "[DONE]") {
		t.Fatal(err)
	}
	for _, req := range up.requests() {
		key := req.Header.Get("Idempotency-Key")
		if key == "" || key == "forged" || keys[key] || len(key) > 255 {
			t.Fatal("幂等键无效或重复")
		}
		keys[key] = true
		if req.Path != "/api/app/relay/v1/chat/completions" || req.Auth != "Bearer "+tg.APIKey || req.Header.Get("X-Omwai-User") != "93" || req.Header.Get("X-Omwai-Group") != "" || req.Body["model"] != tg.UpstreamModel {
			t.Fatal("转发目标或代理身份错误")
		}
	}
	_, err = g.Stream(llmgateway.WithRelayJob(t.Context(), "trial", 1), tg, llmgateway.Request{Messages: []llmgateway.Message{userMsg("hi")}}, func(llmgateway.Event) {})
	reqs := up.requests()
	if err != nil || reqs[2].Header.Get("Idempotency-Key") != reqs[5].Header.Get("Idempotency-Key") {
		t.Fatal("重投未复用幂等键")
	}
	if _, err = streamOnce(t, g, target(up)); !netguard.IsGuardError(err) {
		t.Fatal("普通渠道不能复用回环连接")
	}
}

func TestRelayRejectsUntrustedSnapshot(t *testing.T) {
	up := newUpstream(t, func(http.ResponseWriter, *http.Request, []byte) { t.Error("不应发送凭证") })
	tg := relayTarget(t, up)
	for _, change := range []func(*llmgateway.Target){
		func(v *llmgateway.Target) { v.BaseURL = "https://other.example/api/app/relay" },
		func(v *llmgateway.Target) { v.PathPrefix = "/other" },
		func(v *llmgateway.Target) { v.Headers = nil },
		func(v *llmgateway.Target) { v.Format = llmgateway.FormatGemini },
	} {
		bad := tg
		change(&bad)
		if _, err := streamOnce(t, gateway(), bad); !errors.Is(err, llmgateway.ErrInvalidTarget) {
			t.Fatal(err)
		}
	}
}

func TestRelayDoesNotRetryOrExposeCredentials(t *testing.T) {
	for _, mode := range []string{"idle", "http", "sse"} {
		t.Run(mode, func(t *testing.T) {
			up := newUpstream(t, func(w http.ResponseWriter, r *http.Request, _ []byte) {
				switch mode {
				case "idle":
					<-r.Context().Done()
				case "http":
					http.Error(w, r.Header.Get("Authorization"), 503)
				case "sse":
					sse(w, `{"error":{"message":"`+r.Header.Get("Authorization")+`"}}`)
				}
			})
			tg := relayTarget(t, up)
			rec := &recorder{}
			g := llmgateway.New(llmgateway.Options{Observer: rec, IdleTimeout: 200 * time.Millisecond})
			var stream strings.Builder
			_, err := g.StreamRaw(t.Context(), tg, []byte(`{"messages":[{"role":"user","content":"hi"}]}`), llmgateway.RawLimits{}, func(llmgateway.Event) {}, func(line []byte) { stream.Write(line) })
			var ue *llmgateway.UpstreamError
			if err == nil || len(up.requests()) != 1 || (errors.As(err, &ue) && ue.Retryable) {
				t.Fatal("网关失败不应自动重试")
			}
			if strings.Contains(stream.String()+err.Error()+rec.all()[0].ErrorBody, tg.APIKey) {
				t.Fatal("错误暴露凭证")
			}
		})
	}
}
