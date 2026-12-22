package service_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/service"
)

type gatewayUsers struct{ user *model.User }

func (g *gatewayUsers) GatewayUser(_ context.Context, id uint64, name, role string) (*model.User, error) {
	if g.user == nil {
		g.user = &model.User{BaseModel: model.BaseModel{ID: 42}, GatewayUserID: &id, Username: name, Role: role, Status: model.UserStatusActive}
	}
	return g.user, nil
}
func TestGatewaySession(t *testing.T) {
	ctx := context.Background()
	id, role, status := 9, 10, 200
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/app/exchange" && r.Method == "POST" {
			fmt.Fprintf(w, `{"success":true,"data":{"token":"opaque","expire_at":%d}}`, time.Now().Add(time.Hour).Unix())
			return
		}
		if r.URL.Path != "/api/app/me" || r.Header.Get("Authorization") != "Bearer opaque" {
			t.Error("bad introspection request")
		}
		w.WriteHeader(status)
		fmt.Fprintf(w, `{"success":true,"data":{"id":%d,"username":"creator","role":%d}}`, id, role)
	}))
	defer server.Close()
	svc, err := service.NewGatewayAuth(server.URL, "secret", &gatewayUsers{})
	if err != nil {
		t.Fatal(err)
	}
	login, err := svc.Login(ctx, "code", "verifier")
	if err != nil || login.Role != model.RoleAdmin {
		t.Fatalf("login: %v", err)
	}
	user, err := svc.Authenticate(ctx, login.Token)
	if err != nil || user.ID != 42 {
		t.Fatalf("identity: %v", err)
	}
	for _, tc := range []struct {
		id, role, status int
		want             error
	}{{11, 10, 200, errcode.ErrUnauthorized}, {9, 1, 200, errcode.ErrUnauthorized}, {9, 10, 401, errcode.ErrUnauthorized}, {9, 10, 503, errcode.ErrInternal}} {
		id, role, status = tc.id, tc.role, tc.status
		if _, err = svc.Authenticate(ctx, login.Token); err != tc.want {
			t.Errorf("case %+v: %v", tc, err)
		}
	}
}
