package service

import (
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"slices"
	"strings"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/provider"
	"video-canvas/internal/provider/modelcfg"
)

// GatewayModelView 不暴露网关上游名称、渠道或私有系统提示。
type GatewayModelView struct {
	provider.ModelInfo
	Enabled    bool `json:"enabled"`
	Sort       int  `json:"sort"`
	Overridden bool `json:"overridden"`
}

// SetModelSettings 仅在启动组装时注入创作站设置与审计。
func (g *GatewayPlatform) SetModelSettings(settings *SettingsService) { g.settings = settings }

// 每个字段独立 upsert，避免多个管理端修改不同字段时互相覆盖。摘要让长 key 也符合设置键 64 字符限制。
func modelSettingPrefix(key string) string {
	digest := sha256.Sum256([]byte(key))
	return "gw_model." + base64.RawURLEncoding.EncodeToString(digest[:]) + "."
}

// 只读取当前分组实时存在的模型；已重置的字段以空串表示继承。
func (row *gatewayModel) applySettings(values map[string]string) error {
	row.Enabled = true
	prefix := modelSettingPrefix(row.Key)
	system := row.Capabilities.System
	for field, dst := range map[string]any{"label": &row.Label, "vendor": &row.Vendor, "hint": &row.Hint, "tags": &row.Tags, "enabled": &row.Enabled, "sort": &row.Sort} {
		if raw := values[prefix+field]; raw != "" {
			if json.Unmarshal([]byte(raw), dst) != nil {
				return errcode.ErrInternal
			}
			row.Overridden = true
		}
	}
	if raw := values[prefix+"caps"]; raw != "" {
		p, ok := modelcfg.ParseGatewayPatch(row.Kind, []byte(raw))
		if !ok || p.Capabilities == nil {
			return errcode.ErrInternal
		}
		row.Capabilities = *p.Capabilities
		row.Capabilities.System = system
		row.Overridden = true
	}
	return nil
}

// 每次从用户自己的网关目录开始合并，绝不由本地配置生成目录项。
func (g *GatewayPlatform) modelDirectory(ctx context.Context) ([]gatewayModel, string, error) {
	var rows []gatewayModel
	id, err := g.api(ctx, "models", nil, &rows)
	if err != nil {
		return nil, "", err
	}
	var values map[string]string
	if g.settings != nil {
		values, err = g.settings.repo.GetAll(ctx)
		if err != nil {
			return nil, "", err
		}
	}
	out := rows[:0]
	for _, row := range rows {
		if row.Key == "" || row.Upstream == "" {
			continue
		}
		if err := row.applySettings(values); err != nil {
			return nil, "", err
		}
		out = append(out, row)
	}
	slices.SortStableFunc(out, func(a, b gatewayModel) int { return cmp.Compare(a.Sort, b.Sort) })
	return out, id, nil
}

// AdminModels 返回包含下架项的公开模型信息，同序沿用网关顺序。
func (g *GatewayPlatform) AdminModels(ctx context.Context) ([]GatewayModelView, error) {
	rows, _, err := g.modelDirectory(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]GatewayModelView, 0, len(rows))
	for _, row := range rows {
		row.Pricing = row.Pricing.Public()
		row.Capabilities = row.Capabilities.Public()
		if row.Tags == nil {
			row.Tags = []string{}
		}
		out = append(out, GatewayModelView{ModelInfo: row.ModelInfo, Enabled: row.Enabled, Sort: row.Sort, Overridden: row.Overridden})
	}
	return out, nil
}

// UpdateModel 按管理员的实时分组校验 key；只保存显式字段，不固化网关默认值。
func (g *GatewayPlatform) UpdateModel(ctx context.Context, actor uint64, key string, body []byte) error {
	if g.settings == nil {
		return errcode.ErrInternal
	}
	if strings.TrimSpace(key) == "" || len(key) > 256 || strings.ContainsRune(key, 0) {
		return errcode.ErrInvalidParams
	}
	// 1. 不依赖已保存的覆盖，损坏的配置也能重置。
	var rows []gatewayModel
	if _, err := g.api(ctx, "models", nil, &rows); err != nil {
		return err
	}
	i := slices.IndexFunc(rows, func(m gatewayModel) bool { return m.Key == key && m.Upstream != "" })
	if i < 0 {
		return errcode.ErrModelUnavailable
	}
	p, ok := modelcfg.ParseGatewayPatch(rows[i].Kind, body)
	if !ok {
		return errcode.ErrInvalidParams
	}
	// 2. 一次事务更新指定字段，审计只记录键和字段名。
	values, fields, err := modelSettingChanges(key, p)
	if err != nil {
		return err
	}
	if err = g.settings.repo.SetMany(ctx, values, actor); err != nil {
		return err
	}
	adminAudit(ctx, g.settings.audit, actor, "settings.gateway_model", model.AdminAuditTargetSettings, 0, map[string]any{"key": key, "reset": p.Reset, "fields": fields})
	return nil
}

// 能力作为整体保存，保留有序参数并复用相同的解析校验。
func modelSettingChanges(key string, p modelcfg.GatewayPatch) (map[string]string, []string, error) {
	prefix := modelSettingPrefix(key)
	values := map[string]string{}
	var fields []string
	data, err := json.Marshal(p)
	if err != nil {
		return nil, nil, errcode.ErrInvalidParams
	}
	var raw map[string]json.RawMessage
	if json.Unmarshal(data, &raw) != nil {
		return nil, nil, errcode.ErrInternal
	}
	for _, field := range []string{"label", "hint", "vendor", "tags", "enabled", "sort", "capabilities"} {
		v, ok := raw[field]
		if !ok && !p.Reset {
			continue
		}
		fields = append(fields, field)
		if field == "capabilities" {
			field = "caps"
			if ok {
				v = []byte(`{"capabilities":` + string(v) + `}`)
			}
		}
		values[prefix+field] = string(v)
	}
	return values, fields, nil
}
