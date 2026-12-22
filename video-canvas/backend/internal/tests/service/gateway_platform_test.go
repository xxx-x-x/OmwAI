package service_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/logger"
	"video-canvas/internal/provider"
	"video-canvas/internal/service"
)

func (g *gatewayUsers) GetByID(_ context.Context, id uint64) (*model.User, error) { return g.user, nil }

func TestGatewayPlatform(t *testing.T) {
	secret := strings.Repeat("s", 32)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Omwai-User") != "93" || r.Header.Get("Authorization") != "Bearer "+secret {
			t.Error("incorrect delegated identity")
		}
		switch r.URL.Path {
		case "/api/app/models":
			fmt.Fprint(w, `{"success":true,"data":[{"key":"pic","kind":"image","label":"Image","upstream_model":"vendor/image","pricing":{"billing":"per_call","unit":59},"capabilities":{"ops":["t2i"],"params":{"size":{"type":"enum","default":"square"}},"system":"private"}}]}`)
		case "/api/app/estimate":
			var body map[string]any
			if json.NewDecoder(r.Body).Decode(&body) != nil || body["model"] != "vendor/image" {
				t.Error("wrong model")
			}
			input, ok := body["input"].(map[string]any)
			if !ok || input["size"] != "square" || len(input) != 1 {
				t.Errorf("estimate must only send configured parameters: %v", input)
			}
			fmt.Fprint(w, `{"success":true,"data":{"credits":59}}`)
		case "/api/app/balance":
			fmt.Fprint(w, `{"success":true,"data":{"balance":99,"available":88,"frozen":11}}`)
		case "/api/app/relay/v1/images/generations":
			if r.Header.Get("Idempotency-Key") != "task-1" {
				t.Error("missing task identity")
			}
			w.WriteHeader(201)
		default:
			t.Errorf("unexpected request: %s", r.URL.Path)
		}
	}))
	defer srv.Close()
	id := uint64(93)
	users := &gatewayUsers{user: &model.User{BaseModel: model.BaseModel{ID: 7}, GatewayUserID: &id, Status: model.UserStatusActive}}
	auth, err := service.NewGatewayAuth(srv.URL, "test", users)
	if err != nil {
		t.Fatal(err)
	}
	g, err := service.NewGatewayPlatform(auth, secret, users)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = g.ListModels(t.Context(), ""); err == nil {
		t.Fatal("missing identity allowed")
	}
	ctx := logger.WithUser(t.Context(), 7)
	models, err := g.ListModels(ctx, "image")
	if err != nil || len(models) != 1 || models[0].Pricing.Unit != 59 || models[0].Capabilities.System != "" {
		t.Fatalf("listing: %+v %v", models, err)
	}
	if _, err = g.Snapshot(ctx, "local"); err != provider.ErrModelUnavailable {
		t.Fatal("accepted unlisted model")
	}
	snap, err := g.Snapshot(ctx, "pic")
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(snap)
	if strings.Contains(string(raw), secret) || snap.Model.Pricing.Unit != 0 || snap.Channel.Headers["X-Omwai-User"] != "93" {
		t.Fatal("snapshot leaks key or charges twice")
	}
	price, err := g.Estimate(ctx, "pic", map[string]any{"prompt": "private", "size": "ignored"})
	if err != nil || price != 59 {
		t.Fatalf("estimate: %d %v", price, err)
	}
	balance, err := g.Balance(ctx)
	if err != nil || balance.Available != 88 {
		t.Fatalf("balance: %v", err)
	}
	req, _ := http.NewRequest("POST", "/v1/images/generations", nil)
	req.Header.Set("Idempotency-Key", "task-1")
	res, err := g.Relay(ctx, 7, req)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	req, _ = http.NewRequest("GET", "https://untrusted.invalid/v1/videos", nil)
	if _, err = g.Relay(ctx, 7, req); err == nil {
		t.Fatal("absolute relay URL allowed")
	}
}
