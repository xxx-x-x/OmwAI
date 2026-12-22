package service_test

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/logger"
	"video-canvas/internal/provider"
	"video-canvas/internal/service"
)

func TestGatewaySparseModelUpdates(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintf(w, `{"success":true,"data":[{"key":"pic","kind":"image","label":"Live %s","upstream_model":"art","capabilities":{"ops":["t2i"],"prompt":{"max_length":%s}}}]}`, r.Header.Get("X-Omwai-User"), r.Header.Get("X-Omwai-User"))
	}))
	defer srv.Close()
	id := uint64(100)
	users := &gatewayUsers{user: &model.User{BaseModel: model.BaseModel{ID: 7}, GatewayUserID: &id, Status: model.UserStatusActive}}
	auth, err := service.NewGatewayAuth(srv.URL, "test", users)
	if err != nil {
		t.Fatal(err)
	}
	g, err := service.NewGatewayPlatform(auth, strings.Repeat("s", 32), users)
	if err != nil {
		t.Fatal(err)
	}
	g.SetModelSettings(service.NewSettingsService(newFakeSettingsRepo(), nil))
	ctx := logger.WithUser(t.Context(), 7)
	for _, body := range []string{`{"enabled":false}`, `{"vendor":"openai"}`} {
		if err := g.UpdateModel(ctx, 7, "pic", []byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	id = 200
	rows, err := g.AdminModels(ctx)
	if err != nil || len(rows) != 1 || rows[0].Enabled || rows[0].Vendor != "openai" || rows[0].Label != "Live 200" || rows[0].Capabilities.Prompt.MaxLength != 200 {
		t.Fatalf("sparse overrides froze the live catalog: %+v %v", rows, err)
	}
	if err := g.UpdateModel(ctx, 7, "pic", []byte(`{"enabled":true}`)); err != nil {
		t.Fatal(err)
	}
	if items, err := g.ListModels(ctx, "image"); err != nil || len(items) != 1 || items[0].Vendor != "openai" {
		t.Fatal(items, err)
	}
}

func TestGatewayModelOverrides(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/app/estimate" {
			var body struct {
				Model string
				Input map[string]any
			}
			if json.NewDecoder(r.Body).Decode(&body) != nil || body.Model != "vendor/pic" || body.Input["size"] != "wide" || len(body.Input) != 1 {
				t.Errorf("estimate: %+v", body)
			}
			fmt.Fprint(w, `{"success":true,"data":{"credits":27}}`)
			return
		}
		if r.Header.Get("X-Omwai-User") == "5" {
			fmt.Fprint(w, `{"success":true,"data":[]}`)
			return
		}
		fmt.Fprint(w, `{"success":true,"data":[{"key":"pic","label":"Original","kind":"image","upstream_model":"vendor/pic","pricing":{"billing":"per_call","unit":27}},{"key":"other","kind":"image","upstream_model":"other"}]}`)
	}))
	defer srv.Close()
	id := uint64(4)
	users := &gatewayUsers{user: &model.User{BaseModel: model.BaseModel{ID: 7}, GatewayUserID: &id, Status: model.UserStatusActive}}
	auth, err := service.NewGatewayAuth(srv.URL, "test", users)
	if err != nil {
		t.Fatal(err)
	}
	repo, audit := newFakeSettingsRepo(), &fakeAudit{}
	platform := func() *service.GatewayPlatform {
		g, err := service.NewGatewayPlatform(auth, strings.Repeat("s", 32), users)
		if err != nil {
			t.Fatal(err)
		}
		g.SetModelSettings(service.NewSettingsService(repo, audit))
		return g
	}
	g := platform()
	ctx := logger.WithUser(t.Context(), 7)
	const cfg = `{"label":"Edited","hint":"Custom","vendor":"vendor","tags":["New"],"enabled":true,"sort":2,"capabilities":{"ops":["t2i"],"prompt":{"max_length":400},"params":{"size":{"type":"enum","label":"Size","open":true,"options":["wide","square"],"default":"wide"}}}}`
	for _, bad := range []string{`{"enabled":null}`, `{"reset":true,"sort":1}`, strings.Replace(cfg, "t2i", "t2v", 1), strings.Replace(cfg, "Edited", " ", 1), strings.Replace(cfg, `"ops"`, `"system":"private","ops"`, 1), strings.Replace(cfg, `"type"`, `"unknown":true,"type"`, 1)} {
		if err := g.UpdateModel(ctx, 7, "pic", []byte(bad)); !errors.Is(err, errcode.ErrInvalidParams) {
			t.Fatalf("invalid config: %v", err)
		}
	}
	if err := g.UpdateModel(ctx, 7, "pic", []byte(cfg)); err != nil {
		t.Fatal(err)
	}
	g = platform()
	rows, err := g.ListModels(ctx, "image")
	if err != nil || len(rows) != 2 || rows[1].Label != "Edited" || rows[1].Pricing.Unit != 27 || repo.by != 7 || len(audit.logs) != 1 {
		t.Fatalf("catalog: %+v %v", rows, err)
	}
	snap, err := g.Snapshot(ctx, "pic")
	if err != nil || snap.Model.Label != "Edited" || snap.Model.UpstreamModel != "vendor/pic" || snap.Model.Pricing.Unit != 0 {
		t.Fatalf("snapshot: %+v %v", snap, err)
	}
	if _, err = g.Estimate(ctx, "pic", map[string]any{"size": "wrong"}); !errors.Is(err, errcode.ErrInvalidParams) {
		t.Fatal(err)
	}
	if price, err := g.Estimate(ctx, "pic", map[string]any{"prompt": "secret"}); err != nil || price != 27 {
		t.Fatal(price, err)
	}
	id = 5
	if rows, err := g.AdminModels(ctx); err != nil || len(rows) != 0 {
		t.Fatal(rows, err)
	}
	if err := g.UpdateModel(ctx, 7, "pic", []byte(`{"reset":true}`)); !errors.Is(err, errcode.ErrModelUnavailable) {
		t.Fatal(err)
	}
	id = 4
	if err := g.UpdateModel(ctx, 7, "pic", []byte(`{"enabled":false}`)); err != nil {
		t.Fatal(err)
	}
	if rows, err := g.AdminModels(ctx); err != nil || rows[1].Enabled || rows[1].Label != "Edited" {
		t.Fatal(rows, err)
	}
	if _, err = g.Snapshot(ctx, "pic"); !errors.Is(err, provider.ErrModelUnavailable) {
		t.Fatal(err)
	}
	if _, err = g.Estimate(ctx, "pic", nil); !errors.Is(err, errcode.ErrModelUnavailable) {
		t.Fatal(err)
	}
	if err := g.UpdateModel(ctx, 7, "pic", []byte(`{"reset":true}`)); err != nil {
		t.Fatal(err)
	}
	if rows, err := g.AdminModels(ctx); err != nil || rows[0].Label != "Original" || rows[0].Overridden || !rows[0].Enabled || len(audit.logs) != 3 {
		t.Fatal(rows, err)
	}
}
