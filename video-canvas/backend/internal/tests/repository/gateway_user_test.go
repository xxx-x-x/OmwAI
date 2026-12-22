package repository_test

import (
	"testing"

	"video-canvas/internal/model"
	"video-canvas/internal/repository"
)

func TestGatewayUserMapping(t *testing.T) {
	db := isolatedDB(t, &model.User{})
	repo := repository.NewUserRepository(db)
	ctx := t.Context()
	first, err := repo.GatewayUser(ctx, 17, "creator", model.RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	if first.ID == 0 || first.Role != model.RoleUser {
		t.Fatal("first login must not bootstrap an administrator")
	}
	again, err := repo.GatewayUser(ctx, 17, "renamed", model.RoleAdmin)
	if err != nil {
		t.Fatal(err)
	}
	if first.ID != again.ID || again.Role != model.RoleAdmin || again.Nickname != "creator" {
		t.Fatalf("wrong mapping: id=%d role=%s", again.ID, again.Role)
	}
	other, err := repo.GatewayUser(ctx, 18, "creator", model.RoleUser)
	if err != nil {
		t.Fatal(err)
	}
	if other.ID == first.ID {
		t.Fatal("same nickname must not merge accounts")
	}
}
