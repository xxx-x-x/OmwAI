package service

import (
	"context"
	"encoding/base64"
	"net/url"
	"regexp"
	"strings"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
)

type InspirationRepo interface {
	Cover(context.Context, string, bool) (string, error)
	List(context.Context, bool) ([]model.Inspiration, error)
	Apply(context.Context, uint64, *model.InspirationCommand) (int64, error)
	Favorites(context.Context, uint64) ([]string, error)
}

type InspirationService struct{ Repo InspirationRepo }

func validCover(value string) bool {
	if ok, _ := regexp.MatchString(`^/presets/style/[a-zA-Z0-9_-]+\.webp$`, value); ok {
		return true
	}
	header, raw, ok := strings.Cut(value, ",")
	if !ok || len(raw) > 1500000 || (header != "data:image/jpeg;base64" && header != "data:image/png;base64" && header != "data:image/webp;base64") {
		return false
	}
	_, err := base64.StdEncoding.DecodeString(raw)
	return err == nil && raw != ""
}

func validInspiration(item model.Inspiration) bool {
	if strings.TrimSpace(item.Name) == "" || strings.TrimSpace(item.Prompt) == "" || strings.TrimSpace(item.Category) == "" || !validCover(item.Cover) {
		return false
	}
	if item.Source != "" {
		link, err := url.Parse(item.Source)
		if err != nil || link.Scheme != "https" || link.Host == "" {
			return false
		}
	}
	return len(item.Name) <= 1024 && len(item.Prompt) <= 128000 && len(item.Category) <= 256
}

func ValidateInspiration(cmd *model.InspirationCommand) error {
	invalid := errcode.ErrInvalidParams
	if cmd.Action == "import" || cmd.Action == "edit" {
		if len(cmd.Items) == 0 || len(cmd.Items) > 50 || (cmd.Action == "edit" && len(cmd.Items) != 1) {
			return invalid
		}
		cmd.Keys = nil
		for index, item := range cmd.Items {
			if !validInspiration(item) {
				return invalid
			}
			cmd.Keys = append(cmd.Keys, item.Key)
			item.Status = "pending"
			item.Slot, item.ReviewedBy, item.Views, item.Remixes = 0, 0, 0, 0
			cmd.Items[index] = item
		}
	}
	if len(cmd.Keys) == 0 || len(cmd.Keys) > 1000 {
		return invalid
	}
	keyPattern := regexp.MustCompile(`^[a-zA-Z0-9:_-]{1,120}$`)
	for _, key := range cmd.Keys {
		if !keyPattern.MatchString(key) {
			return invalid
		}
	}
	switch cmd.Action {
	case "publish":
		if !cmd.Authorized {
			return invalid
		}
	case "feature":
		if len(cmd.Keys) != 1 || cmd.Slot < 0 || cmd.Slot > 3 {
			return invalid
		}
	case "save", "unsave", "view", "remix":
		if len(cmd.Keys) != 1 {
			return invalid
		}
	case "hide", "delete", "import", "edit":
	default:
		return invalid
	}
	return nil
}

func (svc *InspirationService) Read(ctx context.Context, admin bool, key string) (any, error) {
	if key != "" {
		cover, err := svc.Repo.Cover(ctx, key, admin)
		if err != nil {
			return nil, errcode.ErrInternal
		}
		if cover == "" {
			return nil, errcode.ErrNotFound
		}
		return cover, nil
	}
	items, err := svc.Repo.List(ctx, admin)
	if err != nil {
		return nil, errcode.ErrInternal
	}
	return items, nil
}

func (svc *InspirationService) Saved(ctx context.Context, user uint64) ([]string, error) {
	keys, err := svc.Repo.Favorites(ctx, user)
	if err != nil {
		return nil, errcode.ErrInternal
	}
	return keys, nil
}

func (svc *InspirationService) Change(ctx context.Context, user uint64, scope string, cmd *model.InspirationCommand) (int64, error) {
	if err := ValidateInspiration(cmd); err != nil {
		return 0, err
	}
	switch cmd.Action {
	case "view", "remix":
		if scope != "metrics" {
			return 0, errcode.ErrInvalidParams
		}
	case "save", "unsave":
		if scope != "favorite" || user == 0 {
			return 0, errcode.ErrInvalidParams
		}
	default:
		if scope != "admin" || user == 0 {
			return 0, errcode.ErrInvalidParams
		}
	}
	count, err := svc.Repo.Apply(ctx, user, cmd)
	if err != nil {
		return 0, errcode.ErrInternal
	}
	if count == 0 && (cmd.Action == "feature" || cmd.Action == "edit") {
		return 0, errcode.ErrNotFound
	}
	return count, nil
}
