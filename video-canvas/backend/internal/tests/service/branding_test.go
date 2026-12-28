package service_test

import (
	"strings"
	"testing"
	"video-canvas/internal/model"
	"video-canvas/internal/service"
)

func TestBranding(t *testing.T) {
	repo := newFakeSettingsRepo()
	svc := service.NewSettingsService(repo, &fakeAudit{})
	ctx := t.Context()
	empty := model.Branding{}
	if got, err := svc.Branding(ctx); err != nil || got != empty {
		t.Fatal(got, err)
	}
	const pixel = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
	brand := model.Branding{Name: "OmwAI", Title: "Studio", Description: "视频创作", Logo: pixel, DarkLogo: pixel, Icon: pixel}
	if err := svc.UpdateBranding(ctx, 7, brand); err != nil {
		t.Fatal(err)
	}
	for _, invalid := range []model.Branding{{Name: strings.Repeat("镜", 33)}, {Logo: "https://example.org"}, {DarkLogo: "data:image/png;base64,YQ=="}, {Icon: "data:image/svg+xml,<svg/>"}} {
		if err := svc.UpdateBranding(ctx, 7, invalid); err == nil {
			t.Fatal(invalid)
		}
	}
	if got, err := svc.Branding(ctx); err != nil || got != brand || repo.by != 7 {
		t.Fatal(got, err)
	}
	if err := svc.UpdateBranding(ctx, 7, empty); err != nil {
		t.Fatal(err)
	}
	if got, err := svc.Branding(ctx); err != nil || got != empty {
		t.Fatal(got, err)
	}
}
