package handler_test

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"

	"video-canvas/internal/handler"
	"video-canvas/internal/model"
	"video-canvas/internal/service"

	"github.com/gin-gonic/gin"
)

type inspirationFake struct{ service.InspirationRepo }

func (inspirationFake) List(_ context.Context, admin bool) ([]model.Inspiration, error) {
	return []model.Inspiration{{Name: "public"}}, nil
}
func (inspirationFake) Cover(_ context.Context, key string, admin bool) (string, error) {
	return "", nil
}
func (inspirationFake) Apply(_ context.Context, user uint64, cmd *model.InspirationCommand) (int64, error) {
	return 1, nil
}

func TestInspirationPublic(t *testing.T) {
	api := handler.InspirationHandler{Service: &service.InspirationService{Repo: inspirationFake{}}}
	engine := gin.New()
	engine.GET("/", api.List(false))
	engine.POST("/", api.Change("metrics"))
	for _, sample := range []struct {
		method, path, body string
		status             int
	}{
		{"GET", "/", "", 200}, {"GET", "/?cover=hidden", "", 404}, {"POST", "/", "{}", 400},
		{"POST", "/", `{"action":"publish","authorized":true,"keys":["a"]}`, 400},
		{"POST", "/", `{"action":"view","keys":["a"]}`, 200},
	} {
		req := httptest.NewRequest(sample.method, sample.path, strings.NewReader(sample.body))
		req.Header.Set("Content-Type", "application/json")
		result := httptest.NewRecorder()
		engine.ServeHTTP(result, req)
		if result.Code != sample.status || sample.status == 400 && !strings.Contains(result.Body.String(), "10001") {
			t.Errorf("%+v: %d %s", sample, result.Code, result.Body.String())
		}
	}
}
