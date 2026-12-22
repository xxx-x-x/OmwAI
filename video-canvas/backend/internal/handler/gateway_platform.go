package handler

import (
	"io"
	"net/http"

	"github.com/gin-gonic/gin"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/pkg/response"
	"video-canvas/internal/service"
)

type GatewayPlatformHandler struct {
	Platform    *service.GatewayPlatform
	AgentPolicy *service.AgentPolicyService
}

// GatewayModels 返回管理员所属分组的完整目录，含已下架的模型。
func (h *GatewayPlatformHandler) GatewayModels(c *gin.Context) {
	rows, err := h.Platform.AdminModels(c.Request.Context())
	gatewayResponse(c, rows, err)
}

// UpdateGatewayModel 保留参数书写顺序，由服务层严格校验覆盖字段。
func (h *GatewayPlatformHandler) UpdateGatewayModel(c *gin.Context) {
	body, err := io.ReadAll(http.MaxBytesReader(c.Writer, c.Request.Body, 64<<10))
	if err != nil {
		response.Fail(c, errcode.ErrInvalidParams)
		return
	}
	gatewayResponse(c, nil, h.Platform.UpdateModel(c.Request.Context(), actorID(c), c.Param("key"), body))
}

func (h *GatewayPlatformHandler) AgentConfig(c *gin.Context) {
	view, err := h.AgentPolicy.Admin(c.Request.Context())
	gatewayResponse(c, view, err)
}

func (h *GatewayPlatformHandler) UpdateAgentConfig(c *gin.Context) {
	var req struct {
		Enabled       *bool    `json:"enabled" binding:"required"`
		DefaultModel  *string  `json:"default_model" binding:"required,max=256"`
		AllowedModels []string `json:"allowed_models" binding:"required,max=2048,dive,required,max=256"`
		SystemPrompt  *string  `json:"system_prompt" binding:"required,max=4000"`
	}
	if !BindJSON(c, &req) {
		return
	}
	cfg := model.AgentPolicy{Enabled: *req.Enabled, DefaultModel: *req.DefaultModel, AllowedModels: req.AllowedModels, SystemPrompt: *req.SystemPrompt}
	view, err := h.AgentPolicy.Update(c.Request.Context(), actorID(c), cfg)
	gatewayResponse(c, view, err)
}

// Estimate 由当前登录用户的模型目录解析上游名称，不使用浏览器提交的分组或用户编号。
func (h *GatewayPlatformHandler) Estimate(c *gin.Context) {
	var req struct {
		Model string         `json:"model" binding:"required,max=256"`
		Input map[string]any `json:"input"`
	}
	if !BindJSON(c, &req) {
		return
	}
	value, err := h.Platform.Estimate(c.Request.Context(), req.Model, req.Input)
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, gin.H{"credits": value})
}

// Balance 只展示网关额度。
func (h *GatewayPlatformHandler) Balance(c *gin.Context) {
	view, err := h.Platform.Balance(c.Request.Context())
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, view)
}

// Usage 返回当前账号的消费流水。
func (h *GatewayPlatformHandler) Usage(c *gin.Context) {
	var query model.MeLedgerReq
	if !BindQuery(c, &query) {
		return
	}
	view, err := h.Platform.Usage(c.Request.Context(), query)
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, view)
}
