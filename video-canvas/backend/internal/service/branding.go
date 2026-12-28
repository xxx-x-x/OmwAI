package service

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"image/png"
	"strings"
	"unicode/utf8"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
)

func (s *SettingsService) Branding(ctx context.Context) (model.Branding, error) {
	var brand model.Branding
	var raw string
	var err error
	if reader, ok := s.repo.(interface {
		GetBranding(context.Context) (string, error)
	}); ok {
		raw, err = reader.GetBranding(ctx)
	} else {
		var settings map[string]string
		settings, err = s.repo.GetAll(ctx)
		raw = settings[model.SettingBranding]
	}
	if err == nil && raw != "" {
		err = json.Unmarshal([]byte(raw), &brand)
	}
	return brand, err
}

func validBrandImage(value string) bool {
	if value == "" {
		return true
	}
	encoded, ok := strings.CutPrefix(value, "data:image/png;base64,")
	if !ok || len(encoded) > 180000 {
		return false
	}
	data, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return false
	}
	cfg, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width > 256 || cfg.Height > 256 {
		return false
	}
	_, err = png.Decode(bytes.NewReader(data))
	return err == nil
}

func (s *SettingsService) UpdateBranding(ctx context.Context, actorID uint64, brand model.Branding) error {
	brand.Name = strings.TrimSpace(brand.Name)
	brand.Title = strings.TrimSpace(brand.Title)
	brand.Description = strings.TrimSpace(brand.Description)
	if utf8.RuneCountInString(brand.Name) > 32 || utf8.RuneCountInString(brand.Title) > 80 || utf8.RuneCountInString(brand.Description) > 200 {
		return errcode.ErrInvalidParams.WithMsg("品牌名称、标题和描述最多分别为 32、80 和 200 字")
	}
	for _, value := range []string{brand.Logo, brand.DarkLogo, brand.Icon} {
		if !validBrandImage(value) {
			return errcode.ErrInvalidParams.WithMsg("品牌图片无效或过大")
		}
	}
	raw, err := json.Marshal(brand)
	if err != nil {
		return err
	}
	if err := s.repo.SetMany(ctx, map[string]string{model.SettingBranding: string(raw)}, actorID); err != nil {
		return err
	}
	adminAudit(ctx, s.audit, actorID, "settings.branding", model.AdminAuditTargetSettings, 0, map[string]any{"name": brand.Name})
	return nil
}
