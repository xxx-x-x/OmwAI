package router_test

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"video-canvas/internal/handler"
	"video-canvas/internal/router"
	"video-canvas/internal/service"
)

func TestGatewayAccountFlow(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Cookie") != "" {
			t.Error("browser cookie forwarded")
		}
		var body map[string]string
		if r.Method == "POST" && json.NewDecoder(r.Body).Decode(&body) != nil {
			t.Error("invalid upstream request")
		}
		switch r.URL.Path {
		case "/api/status":
			fmt.Fprint(w, `{"success":true,"data":{"register_enabled":true,"password_register_enabled":true,"password_login_enabled":true,"email_verification":true,"private":"not-public"}}`)
		case "/api/verification":
			if r.URL.Query().Get("email") != "a+b@example.org" || r.URL.Query().Get("turnstile") != "a&b" {
				t.Error("verification query")
			}
			fmt.Fprint(w, `{"success":true}`)
		case "/api/user/register":
			if body["verification_code"] != "fc47a2" || body["email"] != "a+b@example.org" || body["role"] != "" {
				t.Error("registration fields")
			}
			fmt.Fprint(w, `{"success":true}`)
		case "/api/user/login/encryption-key":
			fmt.Fprint(w, `{"success":true,"data":{"enabled":false}}`)
		case "/api/user/login":
			switch body["username"] {
			case "mfa":
				fmt.Fprint(w, `{"success":true,"data":{"require_verification":true,"flow_token":"pending","methods":[{"method":"2fa","available":true}]}}`)
				return
			case "artist":
				if body["password"] != "example-test" {
					t.Error("password missing")
				}
			default:
				fmt.Fprint(w, `{"success":false,"message":"not-public"}`)
				return
			}
			w.Header().Set("Set-Cookie", "refresh=not-public")
			fmt.Fprint(w, `{"success":true,"data":{"access_token":"not-public"}}`)
		case "/api/user/login/verify":
			if body["flow_token"] != "pending" || body["method"] != "2fa" || body["code"] != "012345" {
				t.Error("verification fields")
			}
			fmt.Fprint(w, `{"success":true,"data":{"access_token":"not-public"}}`)
		case "/api/app/authorize":
			if r.Header.Get("Authorization") != "Bearer not-public" {
				t.Error("wrong dashboard authorization")
			}
			fmt.Fprintf(w, `{"success":true,"data":{"code":%q}}`, body["challenge"])
		case "/api/app/exchange":
			digest := sha256.Sum256([]byte(body["verifier"]))
			if body["code"] != base64.RawURLEncoding.EncodeToString(digest[:]) {
				t.Error("challenge mismatch")
			}
			fmt.Fprintf(w, `{"success":true,"data":{"token":"limited","expire_at":%d}}`, time.Now().Add(time.Hour).Unix())
		case "/api/app/me":
			if r.Header.Get("Authorization") != "Bearer limited" {
				t.Error("wrong session")
			}
			fmt.Fprint(w, `{"success":true,"data":{"id":7,"username":"artist","role":1}}`)
		default:
			t.Errorf("unexpected endpoint %s", r.URL.Path)
			w.WriteHeader(404)
		}
	}))
	defer server.Close()
	auth, err := service.NewGatewayAuth(server.URL, proxyJWTSecret, mappedUsers{})
	if err != nil {
		t.Fatal(err)
	}
	routes := router.New("test", proxyJWTSecret, router.Handlers{Gateway: &handler.GatewayHandler{Auth: auth}})
	for _, tc := range []struct {
		path, body string
		status     int
		key        string
	}{
		{"config", "", 200, `"register_enabled":true`},
		{"gateway/register/code", `{"email":"a+b@example.org","turnstile":"a&b"}`, 200, `"code":0`},
		{"gateway/register", `{"username":"artist","password":"example-test","role":"admin","email":"a+b@example.org","code":"fc47a2"}`, 200, `"role":"user"`},
		{"gateway/register", `{"username":"mfa","password":"example-test","email":"a+b@example.org","code":"fc47a2"}`, 200, `"registered":true`},
		{"login", `{"username":"wrong","password":"invalid"}`, 401, `"code":20003`},
		{"login", `{"username":"mfa","password":"example-test"}`, 200, `"challenge_id":"pending"`},
		{"login/verify", `{"challenge_id":"pending","method":"2fa","code":"012345"}`, 200, `"token":"`},
	} {
		method := "POST"
		if tc.body == "" {
			method = "GET"
		}
		req := httptest.NewRequest(method, "/api/v1/auth/"+tc.path, strings.NewReader(tc.body))
		req.Header.Set("Cookie", "visitor=local")
		w := httptest.NewRecorder()
		routes.ServeHTTP(w, req)
		if w.Code != tc.status || !strings.Contains(w.Body.String(), tc.key) || strings.Contains(w.Body.String(), "not-public") || w.Header().Get("Set-Cookie") != "" || w.Header().Get("Cache-Control") != "no-store" {
			t.Errorf("%s: unexpected response %d", tc.path, w.Code)
		}
	}
}
