package service

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/url"
	"strings"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
)

func gatewayRejection(path, message string) error {
	endpoint, _, _ := strings.Cut(path, "?")
	switch endpoint {
	case "user/login":
		return errcode.ErrInvalidCredential
	case "user/login/verify":
		return errcode.ErrCodeInvalid
	case "user/register", "verification":
		switch message {
		case "Username already exists or has been deleted":
			return errcode.ErrUserExists
		case "Email address is already in use":
			return errcode.ErrEmailExists
		case "Verification code is incorrect or has expired":
			return errcode.ErrCodeInvalid
		}
		return errcode.ErrInvalidParams
	case "app/me", "app/exchange":
		return errcode.ErrUnauthorized
	default:
		return errcode.ErrInternal
	}
}

func (g *GatewayAuth) Config(ctx context.Context) (*model.GatewayConfig, error) {
	var status struct {
		Register         bool   `json:"register_enabled"`
		PasswordRegister bool   `json:"password_register_enabled"`
		PasswordLogin    bool   `json:"password_login_enabled"`
		Email            bool   `json:"email_verification"`
		Turnstile        bool   `json:"turnstile_check"`
		SiteKey          string `json:"turnstile_site_key"`
	}
	if err := g.request(ctx, "status", "", nil, &status); err != nil {
		return nil, err
	}
	cfg := &model.GatewayConfig{Gateway: true, PasswordLogin: status.PasswordLogin}
	cfg.RegisterEnabled = status.Register && status.PasswordRegister
	cfg.EmailVerifyRequired = status.Email
	if status.Turnstile {
		cfg.SiteKey = status.SiteKey
	}
	return cfg, nil
}

func (g *GatewayAuth) SendCode(ctx context.Context, req model.GatewayCodeRequest) error {
	query := url.Values{"email": {req.Email}, "turnstile": {req.Turnstile}}
	return g.request(ctx, "verification?"+query.Encode(), "", nil, nil)
}

func (g *GatewayAuth) postAccount(ctx context.Context, path, token string, fields map[string]string, out any) error {
	data, err := json.Marshal(fields)
	if err != nil {
		return errcode.ErrInternal
	}
	return g.request(ctx, path, token, bytes.NewReader(data), out)
}

func (g *GatewayAuth) Register(ctx context.Context, req model.GatewayRegistration) (*model.GatewayLoginResult, error) {
	cfg, err := g.Config(ctx)
	if err != nil {
		return nil, err
	}
	if !cfg.RegisterEnabled {
		return nil, errcode.ErrRegisterClosed
	}
	fields := map[string]string{"username": strings.TrimSpace(req.Username), "password": req.Password, "email": req.Email, "verification_code": req.Code}
	if err = g.postAccount(ctx, "user/register?turnstile="+url.QueryEscape(req.Turnstile), "", fields, nil); err != nil {
		return nil, err
	}
	// 注册已落库；一次性人机验证不能重用，自动登录失败也不能提示重新注册。
	if cfg.PasswordLogin && cfg.SiteKey == "" && req.Turnstile == "" {
		if result, loginErr := g.PasswordLogin(ctx, req.GatewayCredentials); loginErr == nil && result.LoginView != nil {
			return result, nil
		}
	}
	return &model.GatewayLoginResult{Registered: true}, nil
}

func (g *GatewayAuth) PasswordLogin(ctx context.Context, req model.GatewayCredentials) (*model.GatewayLoginResult, error) {
	fields, err := g.passwordFields(ctx, req.Password)
	if err != nil {
		return nil, err
	}
	fields["username"] = strings.TrimSpace(req.Username)
	return g.loginAccount(ctx, "user/login?turnstile="+url.QueryEscape(req.Turnstile), fields)
}

func (g *GatewayAuth) VerifyLogin(ctx context.Context, req model.GatewayVerification) (*model.GatewayLoginResult, error) {
	return g.loginAccount(ctx, "user/login/verify", map[string]string{"flow_token": req.ChallengeID, "method": req.Method, "code": req.Code})
}

func (g *GatewayAuth) loginAccount(ctx context.Context, path string, fields map[string]string) (*model.GatewayLoginResult, error) {
	var login struct {
		AccessToken string `json:"access_token"`
		Verify      bool   `json:"require_verification"`
		Flow        string `json:"flow_token"`
		Methods     []struct {
			Method    string `json:"method"`
			Available bool   `json:"available"`
		} `json:"methods"`
	}
	if err := g.postAccount(ctx, path, "", fields, &login); err != nil {
		return nil, err
	}
	if login.Verify {
		for _, option := range login.Methods {
			if option.Available && option.Method == "2fa" && login.Flow != "" {
				return &model.GatewayLoginResult{ChallengeID: login.Flow, Methods: []string{"2fa"}}, nil
			}
		}
		return nil, errcode.ErrForbidden
	}
	if login.AccessToken == "" {
		return nil, errcode.ErrInvalidCredential
	}
	// 仅在后端短暂使用控制台令牌，浏览器仍只获得原有的创作端会话。
	var nonce [32]byte
	rand.Read(nonce[:])
	verifier := base64.RawURLEncoding.EncodeToString(nonce[:])
	digest := sha256.Sum256([]byte(verifier))
	var grant struct {
		Code string `json:"code"`
	}
	if err := g.postAccount(ctx, "app/authorize", login.AccessToken, map[string]string{"challenge": base64.RawURLEncoding.EncodeToString(digest[:])}, &grant); err != nil {
		return nil, err
	}
	if grant.Code == "" {
		return nil, errcode.ErrInternal
	}
	view, err := g.Login(ctx, grant.Code, verifier)
	if err != nil {
		return nil, err
	}
	return &model.GatewayLoginResult{LoginView: view}, nil
}
