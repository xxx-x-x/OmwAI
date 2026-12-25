package repository

import (
	"context"
	"errors"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"video-canvas/internal/model"
)

type InspirationRepository struct{ DB *gorm.DB }

func (repo *InspirationRepository) List(ctx context.Context, admin bool) ([]model.Inspiration, error) {
	items := []model.Inspiration{}
	query := repo.DB.WithContext(ctx).Omit("Cover", "Favorites")
	if admin {
		query = repo.DB.WithContext(ctx).Select(`inspirations.key,name,category,tags,prompt,subject,author,source,status,slot,sort,views,remixes,COALESCE(totals.count,0) AS favorites`).Joins(`LEFT JOIN (SELECT key, count(*) AS count FROM inspiration_favorites GROUP BY key) totals ON totals.key=inspirations.key`)
	}
	if !admin {
		query = query.Where("status = ?", "published")
	}
	err := query.Order("sort, inspirations.key").Find(&items).Error
	return items, err
}

func (repo *InspirationRepository) Cover(ctx context.Context, key string, admin bool) (string, error) {
	var item model.Inspiration
	query := repo.DB.WithContext(ctx).Select("cover").Where("key = ?", key)
	if !admin {
		query = query.Where("status = ?", "published")
	}
	err := query.Take(&item).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return "", nil
	}
	return item.Cover, err
}

func (repo *InspirationRepository) Favorites(ctx context.Context, user uint64) ([]string, error) {
	keys := []string{}
	err := repo.DB.WithContext(ctx).Model(&model.InspirationFavorite{}).Where("user_id = ?", user).Pluck("key", &keys).Error
	return keys, err
}

func (repo *InspirationRepository) WithTx(ctx context.Context, fn func(tx *gorm.DB) error) error {
	return repo.DB.WithContext(ctx).Transaction(fn)
}

func (repo *InspirationRepository) Apply(ctx context.Context, user uint64, cmd *model.InspirationCommand) (int64, error) {
	var count int64
	err := repo.WithTx(ctx, func(tx *gorm.DB) error {
		result := changeInspiration(tx, user, cmd)
		count = result.RowsAffected
		return result.Error
	})
	return count, err
}

func changeInspiration(tx *gorm.DB, user uint64, cmd *model.InspirationCommand) *gorm.DB {
	query := tx.Model(&model.Inspiration{}).Where("key IN ?", cmd.Keys)
	switch cmd.Action {
	case "import":
		return tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&cmd.Items)
	case "edit":
		return query.Select("Name", "Category", "Tags", "Subject", "Prompt", "Cover", "Author", "Source", "Status", "Slot", "Sort", "ReviewedBy").Updates(&cmd.Items[0])
	case "publish":
		return query.Updates(map[string]any{"status": "published", "reviewed_by": user})
	case "hide":
		return query.Updates(map[string]any{"status": "hidden", "slot": 0})
	case "delete":
		if result := tx.Where("key IN ?", cmd.Keys).Delete(&model.InspirationFavorite{}); result.Error != nil {
			return result
		}
		return query.Delete(&model.Inspiration{})
	case "feature":
		return featureInspiration(tx, cmd.Keys[0], cmd.Slot)
	case "view":
		return query.Where("status = ?", "published").UpdateColumn("views", gorm.Expr("views + 1"))
	case "remix":
		return query.Where("status = ?", "published").UpdateColumn("remixes", gorm.Expr("remixes + 1"))
	case "save":
		return tx.Exec(`INSERT INTO inspiration_favorites(user_id,key) SELECT ?,key FROM inspirations WHERE key=? AND status='published' ON CONFLICT DO NOTHING`, user, cmd.Keys[0])
	case "unsave":
		return tx.Where("user_id = ? AND key = ?", user, cmd.Keys[0]).Delete(&model.InspirationFavorite{})
	default:
		return tx.Where("1 = 0").Find(&[]model.Inspiration{})
	}
}

func featureInspiration(tx *gorm.DB, key string, slot int) *gorm.DB {
	if result := tx.Exec("LOCK TABLE inspirations IN SHARE ROW EXCLUSIVE MODE"); result.Error != nil {
		return result
	}
	return tx.Exec(`UPDATE inspirations SET slot=CASE WHEN key=? THEN ? ELSE 0 END
	 WHERE (key=? OR (slot=? AND slot>0)) AND EXISTS
	 (SELECT 1 FROM inspirations WHERE key=? AND status='published' AND subject='')`, key, slot, key, slot, key)
}
