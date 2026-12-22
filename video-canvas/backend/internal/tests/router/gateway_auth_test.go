package router_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"video-canvas/internal/handler"
	"video-canvas/internal/middleware"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/utils"
	"video-canvas/internal/router"
	"video-canvas/internal/service"
	agentsvc "video-canvas/internal/service/agent"
)

type agentSettingStore map[string]string

func (s agentSettingStore) GetAll(context.Context) (map[string]string, error) { return s, nil }
func (s agentSettingStore) SetMany(_ context.Context, values map[string]string, actor uint64) error {
	if actor != 42 {
		return fmt.Errorf("unexpected actor %d", actor)
	}
	for k, v := range values {
		s[k] = v
	}
	return nil
}

type mappedUsers struct{}

func (mappedUsers) GatewayUser(_ context.Context, id uint64, name, role string) (*model.User, error) {
	return &model.User{BaseModel: model.BaseModel{ID: 42}, GatewayUserID: &id, Username: name, Role: role, Status: model.UserStatusActive}, nil
}

func (mappedUsers) GetByID(_ context.Context, id uint64) (*model.User, error) {
	external := uint64(7)
	return &model.User{BaseModel: model.BaseModel{ID: id}, GatewayUserID: &external, Status: model.UserStatusActive}, nil
}

func TestGatewayLoginRoutes(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/app/me" && r.URL.Path != "/api/app/exchange" && r.Header.Get("X-Omwai-User") != "7" {
			t.Error("incorrect user mapping")
		}
		switch r.URL.Path {
		case "/api/app/models":
			fmt.Fprint(w, `{"success":true,"data":[{"key":"canvas-image","kind":"image","upstream_model":"art","capabilities":{"ops":["t2i"]}},{"key":"agent-chat","label":"Chat","kind":"agent","upstream_model":"chat"}]}`)
		case "/api/app/estimate":
			fmt.Fprint(w, `{"success":true,"data":{"credits":77}}`)
		case "/api/app/balance":
			fmt.Fprint(w, `{"success":true,"data":{"available":988,"balance":988}}`)
		case "/api/app/usage":
			fmt.Fprint(w, `{"success":true,"data":{"items":[],"page":1,"total":0,"page_size":20}}`)

		case "/api/app/exchange":
			var body map[string]string
			if json.NewDecoder(r.Body).Decode(&body) != nil || body["code"] != "valid" {
				w.WriteHeader(401)
				return
			}
			fmt.Fprintf(w, `{"success":true,"data":{"token":"opaque","expire_at":%d}}`, time.Now().Add(time.Hour).Unix())
		case "/api/app/me":
			fmt.Fprint(w, `{"success":true,"data":{"id":7,"username":"creator","role":1}}`)
		default:
			t.Errorf("unexpected upstream: %s", r.URL.Path)
		}
	}))
	defer server.Close()
	svc, err := service.NewGatewayAuth(server.URL, proxyJWTSecret, mappedUsers{})
	if err != nil {
		t.Fatal(err)
	}
	handlers := router.Handlers{Gateway: &handler.GatewayHandler{Auth: svc}, UserState: func(_ context.Context, id uint64) (*middleware.UserState, error) {
		if id != 42 {
			t.Fatalf("unexpected user %d", id)
		}
		return &middleware.UserState{Role: "user", Status: "active"}, nil
	}, AdminRole: func(context.Context, uint64) (string, error) { return "user", nil }}
	r := router.New("test", proxyJWTSecret, handlers)
	request := func(method, path, body, token string, want int) *httptest.ResponseRecorder {
		t.Helper()
		w := httptest.NewRecorder()
		req := httptest.NewRequest(method, "/api/v1"+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+token)
		r.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("%s: %d want %d", path, w.Code, want)
		}
		return w
	}
	for _, path := range []string{"/auth/login", "/auth/gateway/register", "/auth/gateway/register/code", "/auth/login/verify"} {
		request("POST", path, "{}", "", 400)
	}
	for _, path := range []string{"/auth/register", "/auth/register/code", "/auth/cli/token", "/auth/forgot-password/reset"} {
		request("POST", path, "{}", "", 404)
	}
	for _, path := range []string{"/admin/users", "/admin/settings/register", "/cli/install.sh", "/cli/install.ps1", "/admin/agent/tokens"} {
		request("GET", path, "", "", 404)
	}
	request("POST", "/auth/gateway", "{}", "", 400)
	payload := `{"code":"valid","verifier":"` + strings.Repeat("v", 43) + `"}`
	request("POST", "/auth/gateway", strings.Replace(payload, "valid", "invalid", 1), "", 401)
	w := request("POST", "/auth/gateway", payload, "", 200)
	var res struct {
		Data model.LoginView `json:"data"`
	}
	if json.Unmarshal(w.Body.Bytes(), &res) != nil || res.Data.Token == "" {
		t.Fatal("missing login token")
	}
	request("GET", "/admin/ai/channels", "", res.Data.Token, 403)
	old, _, err := utils.GenerateToken(42, "alice", 0, proxyJWTSecret, "test", 1)
	if err != nil {
		t.Fatal(err)
	}
	request("GET", "/admin/ai/channels", "", old, 401)
	g, err := service.NewGatewayPlatform(svc, strings.Repeat("s", 32), mappedUsers{})
	if err != nil {
		t.Fatal(err)
	}
	request("GET", "/admin/agent/config", "", res.Data.Token, 404)
	const modelsPath = "/admin/ai/gateway-models"
	request("GET", modelsPath, "", res.Data.Token, 404)
	settings := service.NewSettingsService(agentSettingStore{}, nil)
	g.SetModelSettings(settings)
	policy := service.NewAgentPolicy(settings, agentsvc.NewRegistryAgentModels(g))
	handlers.Platform = &handler.GatewayPlatformHandler{Platform: g, AgentPolicy: policy}
	handlers.AIModel = handler.NewAIModelHandler(g)
	r = router.New("test", proxyJWTSecret, handlers)
	for _, path := range []string{"/admin/ai/channels", "/admin/ai/models", "/admin/ai/plugins", "/payment/store", "/admin/payment/settings", "/admin/settings/pricing", "/admin/settings/smtp", "/admin/usage", "/admin/assistant/sessions"} {
		request("GET", path, "", res.Data.Token, 404)
	}
	for _, method := range []string{"GET", "PUT"} {
		request(method, "/admin/agent/config", "", res.Data.Token, 403)
	}
	request("GET", modelsPath, "", res.Data.Token, 403)
	request("PUT", modelsPath+"/agent-chat", `{}`, res.Data.Token, 403)
	handlers.AdminRole = func(context.Context, uint64) (string, error) { return "admin", nil }
	r = router.New("test", proxyJWTSecret, handlers)
	configPath := "/admin/agent/config"
	const chat = modelsPath + "/agent-chat"
	for _, body := range []string{`{}`, `{"reset":true,"pricing":{}}`, `{"reset":true} {}`} {
		if w := request("PUT", chat, body, res.Data.Token, 400); !strings.Contains(w.Body.String(), `"code":10001`) {
			t.Fatal(w.Body.String())
		}
	}
	if w := request("PUT", modelsPath+"/missing", `{"reset":true}`, res.Data.Token, 400); !strings.Contains(w.Body.String(), `"code":40003`) {
		t.Fatal(w.Body.String())
	}
	request("PUT", chat, `{"enabled":false}`, res.Data.Token, 200)
	request("PUT", chat, `{"label":"Assistant","vendor":"openai","sort":-1}`, res.Data.Token, 200)
	w = request("GET", modelsPath, "", res.Data.Token, 200)
	var catalog struct {
		Data []service.GatewayModelView `json:"data"`
	}
	if json.Unmarshal(w.Body.Bytes(), &catalog) != nil || len(catalog.Data) != 2 || catalog.Data[0].Label != "Assistant" || !catalog.Data[0].Overridden || catalog.Data[0].Enabled || !catalog.Data[1].Enabled || strings.Contains(w.Body.String(), "upstream_model") {
		t.Fatal(w.Body.String())
	}
	if w := request("GET", configPath, "", res.Data.Token, 200); !strings.Contains(w.Body.String(), `"models":[]`) {
		t.Fatal(w.Body.String())
	}
	request("PUT", chat, `{"reset":true}`, res.Data.Token, 200)
	request("PUT", configPath, `{}`, res.Data.Token, 400)
	request("PUT", configPath, `{"enabled":false,"default_model":"","allowed_models":[],"system_prompt":""}`, res.Data.Token, 200)
	w = request("GET", configPath, "", res.Data.Token, 200)
	if !strings.Contains(w.Body.String(), `"enabled":false`) || !strings.Contains(w.Body.String(), `"name":"Chat"`) || strings.Contains(w.Body.String(), "canvas-image") {
		t.Fatal(w.Body.String())
	}
	request("GET", "/credits", "", old, 401)
	request("POST", "/models/estimate", "{}", res.Data.Token, 400)
	for path, want := range map[string]string{"/models?kind=image": `"key":"canvas-image"`, "/credits": `"available":988`, "/me/credits/ledger": `"items":[]`} {
		w := request("GET", path, "", res.Data.Token, 200)
		if !strings.Contains(w.Body.String(), want) {
			t.Fatalf("%s: %s", path, w.Body.String())
		}
	}
	w = request("POST", "/models/estimate", `{"model":"canvas-image","input":{}}`, res.Data.Token, 200)
	if !strings.Contains(w.Body.String(), `"credits":77`) {
		t.Fatal(w.Body.String())
	}
}
