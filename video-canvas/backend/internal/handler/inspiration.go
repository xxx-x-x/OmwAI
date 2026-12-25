package handler

import (
	"video-canvas/internal/model"
	"video-canvas/internal/pkg/response"
	"video-canvas/internal/service"

	"github.com/gin-gonic/gin"
)

type InspirationHandler struct{ Service *service.InspirationService }

func (handler *InspirationHandler) List(admin bool) gin.HandlerFunc {
	return func(ctx *gin.Context) {
		ctx.Header("Cache-Control", "private, no-store")
		value, err := handler.Service.Read(ctx.Request.Context(), admin, ctx.Query("cover"))
		if err != nil {
			response.Fail(ctx, err)
			return
		}
		response.OK(ctx, value)
	}
}

func (handler *InspirationHandler) Favorites(ctx *gin.Context) {
	keys, err := handler.Service.Saved(ctx.Request.Context(), currentUserID(ctx))
	if err != nil {
		response.Fail(ctx, err)
		return
	}
	response.OK(ctx, keys)
}

func (handler *InspirationHandler) Change(scope string) gin.HandlerFunc {
	return func(ctx *gin.Context) {
		var cmd model.InspirationCommand
		if !BindJSON(ctx, &cmd) {
			return
		}
		var user uint64
		if scope != "metrics" {
			user = currentUserID(ctx)
		}
		count, err := handler.Service.Change(ctx.Request.Context(), user, scope, &cmd)
		if err != nil {
			response.Fail(ctx, err)
			return
		}
		response.OK(ctx, count)
	}
}
