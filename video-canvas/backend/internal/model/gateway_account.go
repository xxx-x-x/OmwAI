package model

type GatewayConfig struct {
	AuthConfigView
	Gateway       bool   `json:"gateway"`
	PasswordLogin bool   `json:"password_login_enabled"`
	SiteKey       string `json:"turnstile_site_key"`
}

type GatewayCredentials struct {
	Username  string `json:"username" binding:"required,max=320"`
	Password  string `json:"password" binding:"required,max=128"`
	Turnstile string `json:"turnstile" binding:"max=2048"`
}

type GatewayRegistration struct {
	GatewayCredentials
	Email string `json:"email" binding:"omitempty,max=320,email"`
	Code  string `json:"code" binding:"omitempty,len=6"`
}

type GatewayCodeRequest struct {
	Email     string `json:"email" binding:"required,max=320,email"`
	Turnstile string `json:"turnstile" binding:"max=2048"`
}

type GatewayVerification struct {
	ChallengeID string `json:"challenge_id" binding:"required,max=1024"`
	Method      string `json:"method" binding:"required,oneof=2fa"`
	Code        string `json:"code" binding:"required,max=128"`
}

type GatewayLoginResult struct {
	*LoginView
	Registered  bool     `json:"registered,omitempty"`
	ChallengeID string   `json:"challenge_id,omitempty"`
	Methods     []string `json:"methods,omitempty"`
}
