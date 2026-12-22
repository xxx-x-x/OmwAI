package handler

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"video-canvas/internal/middleware"
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/logger"
	"video-canvas/internal/pkg/response"
	"video-canvas/internal/service"
)

type GatewayHandler struct {
	Auth *service.GatewayAuth
}

func gatewayResponse(c *gin.Context, data any, err error) {
	c.Header("Cache-Control", "no-store")
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, data)
}

func bindGateway(c *gin.Context, dst any) bool {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16<<10)
	return BindJSON(c, dst)
}

func (h *GatewayHandler) Config(c *gin.Context) {
	cfg, err := h.Auth.Config(c.Request.Context())
	gatewayResponse(c, cfg, err)
}

func (h *GatewayHandler) SendCode(c *gin.Context) {
	var req model.GatewayCodeRequest
	if bindGateway(c, &req) {
		gatewayResponse(c, nil, h.Auth.SendCode(c.Request.Context(), req))
	}
}

func (h *GatewayHandler) Register(c *gin.Context) {
	var req model.GatewayRegistration
	if bindGateway(c, &req) {
		view, err := h.Auth.Register(c.Request.Context(), req)
		gatewayResponse(c, view, err)
	}
}

func (h *GatewayHandler) PasswordLogin(c *gin.Context) {
	var req model.GatewayCredentials
	if bindGateway(c, &req) {
		view, err := h.Auth.PasswordLogin(c.Request.Context(), req)
		gatewayResponse(c, view, err)
	}
}

func (h *GatewayHandler) VerifyLogin(c *gin.Context) {
	var req model.GatewayVerification
	if bindGateway(c, &req) {
		view, err := h.Auth.VerifyLogin(c.Request.Context(), req)
		gatewayResponse(c, view, err)
	}
}

// Login 兑换授权码，返回与原登录接口相同的响应。
func (h *GatewayHandler) Login(c *gin.Context) {
	var req struct {
		Code     string `json:"code" binding:"required,max=256"`
		Verifier string `json:"verifier" binding:"required,min=43,max=128"`
	}
	if !BindJSON(c, &req) {
		return
	}
	view, err := h.Auth.Login(c.Request.Context(), req.Code, req.Verifier)
	if err != nil {
		response.Fail(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	response.OK(c, view)
}

// RequireSession 替代本地密码登录签发的 JWT 校验，网关不可用时不回退。
func (h *GatewayHandler) RequireSession(c *gin.Context) {
	scheme, raw, ok := strings.Cut(c.GetHeader("Authorization"), " ")
	if !ok || !strings.EqualFold(scheme, "Bearer") {
		response.Fail(c, errcode.ErrUnauthorized)
		return
	}
	u, err := h.Auth.Authenticate(c.Request.Context(), strings.TrimSpace(raw))
	if err != nil {
		response.Fail(c, err)
		return
	}
	c.Set(middleware.CtxUserIDKey, uint(u.ID))
	c.Set(middleware.CtxUsernameKey, u.Username)
	c.Set(middleware.CtxTokenVersionKey, u.TokenVersion)
	c.Request = c.Request.WithContext(logger.WithUser(c.Request.Context(), u.ID))
}
