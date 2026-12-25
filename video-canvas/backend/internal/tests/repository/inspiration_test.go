package repository_test

import (
	"context"
	"os"
	"testing"
	"video-canvas/internal/model"
	"video-canvas/internal/repository"
	"video-canvas/internal/service"

	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func TestInspirationLifecycle(t *testing.T) {
	if os.Getenv("INSPIRATION_LOCAL_TEST") != "1" {
		t.Skip("requires local postgres")
	}
	db, err := gorm.Open(postgres.Open("host=127.0.0.1 port=55432 user=postgres dbname=postgres sslmode=disable"), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	tx := db.Begin()
	defer tx.Rollback()
	if err = tx.Exec("CREATE TEMP TABLE inspirations (LIKE public.inspirations INCLUDING ALL); CREATE TEMP TABLE inspiration_favorites (LIKE public.inspiration_favorites INCLUDING ALL)").Error; err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	repo := &repository.InspirationRepository{DB: tx}
	svc := service.InspirationService{Repo: repo}
	row := model.Inspiration{Key: "demo", Name: "demo", Category: "art", Prompt: "text", Cover: "/presets/style/demo.webp", Status: "published", Slot: 3}
	apply := func(action string) {
		scope := "admin"
		if action == "save" {
			scope = "favorite"
		}
		cmd := model.InspirationCommand{Action: action, Keys: []string{row.Key}, Items: []model.Inspiration{row}, Authorized: true, Slot: 1}
		if _, err := svc.Change(ctx, 1, scope, &cmd); err != nil {
			t.Fatal(action, err)
		}
	}
	apply("import")
	apply("import")
	if rows, err := repo.List(ctx, false); err != nil || len(rows) != 0 {
		t.Fatal("pending exposed", err)
	}
	apply("publish")
	apply("feature")
	apply("save")
	apply("save")
	rows, err := repo.List(ctx, true)
	if err != nil || len(rows) != 1 || rows[0].Slot != 1 || rows[0].Favorites != 1 {
		t.Fatal(rows, err)
	}
	if keys, err := svc.Saved(ctx, 2); err != nil || len(keys) != 0 {
		t.Fatal("favorite crossed accounts", err)
	}
	apply("edit")
	if cover, err := repo.Cover(ctx, row.Key, false); err != nil || cover != "" {
		t.Fatal("edit not hidden", err)
	}
	apply("publish")
	apply("hide")
	apply("delete")
	if keys, err := svc.Saved(ctx, 1); err != nil || len(keys) != 0 {
		t.Fatal("orphan favorite", err)
	}
}
