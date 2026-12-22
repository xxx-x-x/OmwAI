package repository

import (
	"context"
	"gorm.io/gorm/clause"
	"strconv"
	"video-canvas/internal/model"
)

// GatewayUser 以网关 ID 原子建档；冲突时只同步权限，不覆盖本地创作偏好。
func (r *UserRepository) GatewayUser(ctx context.Context, id uint64, name, role string) (*model.User, error) {
	u := model.User{GatewayUserID: &id, Username: "omwai_" + strconv.FormatUint(id, 10), Nickname: name, Password: "!", Role: role, Status: model.UserStatusActive}
	err := r.db.WithContext(ctx).Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "gateway_user_id"}}, DoUpdates: clause.AssignmentColumns([]string{"role", "updated_at"})}, clause.Returning{}).Create(&u).Error
	if err != nil {
		return nil, translate(err)
	}
	if u.DeletedAt.Valid {
		return nil, ErrNotFound
	}
	return &u, nil
}
