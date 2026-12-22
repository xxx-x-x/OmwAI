package service

import (
	"context"
	"encoding/json"
	"slices"
	"strings"
	"unicode/utf8"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
)

const agentPolicyKey = "gateway_agent_policy"

type AgentCatalog interface {
	List(context.Context) ([]model.AgentModelView, error)
}

type AgentPolicyService struct {
	settings *SettingsService
	catalog  AgentCatalog
}

func NewAgentPolicy(settings *SettingsService, catalog AgentCatalog) *AgentPolicyService {
	return &AgentPolicyService{settings: settings, catalog: catalog}
}

func (s *AgentPolicyService) load(ctx context.Context) (model.AgentPolicy, error) {
	var cfg model.AgentPolicy
	values, err := s.settings.repo.GetAll(ctx)
	if err != nil {
		return cfg, err
	}
	raw, ok := values[agentPolicyKey]
	if !ok {
		return model.AgentPolicy{Enabled: true, AllowedModels: []string{}}, nil
	}
	if json.Unmarshal([]byte(raw), &cfg) != nil || cfg.AllowedModels == nil {
		return cfg, errcode.ErrInternal
	}
	return cfg, nil
}

// 管理员读取自己的完整网关目录，不受已保存的白名单限制，否则无法重新启用模型。
func (s *AgentPolicyService) Admin(ctx context.Context) (*model.AgentPolicyView, error) {
	cfg, err := s.load(ctx)
	if err != nil {
		return nil, err
	}
	models, err := s.catalog.List(ctx)
	if err != nil {
		return nil, err
	}
	return &model.AgentPolicyView{AgentPolicy: cfg, Models: models}, nil
}

func (s *AgentPolicyService) Update(ctx context.Context, actor uint64, cfg model.AgentPolicy) (*model.AgentPolicyView, error) {
	if utf8.RuneCountInString(cfg.SystemPrompt) > 4000 || strings.ContainsRune(cfg.SystemPrompt, 0) {
		return nil, errcode.ErrInvalidParams
	}
	view, err := s.Admin(ctx)
	if err != nil {
		return nil, err
	}
	available := make(map[string]bool, len(view.Models))
	for _, m := range view.Models {
		available[m.Key] = true
	}
	// 可以保留旧目录中的选项，但不能凭空添加其他分组的模型。
	selected := make(map[string]bool, len(cfg.AllowedModels))
	for _, key := range cfg.AllowedModels {
		if key == "" || selected[key] || (!available[key] && !slices.Contains(view.AllowedModels, key)) {
			return nil, errcode.ErrAgentModelNA
		}
		selected[key] = true
	}
	if key := cfg.DefaultModel; key != "" && ((!available[key] && key != view.DefaultModel) || (len(selected) > 0 && !selected[key])) {
		return nil, errcode.ErrAgentModelNA
	}
	if cfg.AllowedModels == nil {
		cfg.AllowedModels = []string{}
	}
	cfg.SystemPrompt = strings.TrimSpace(cfg.SystemPrompt)
	data, err := json.Marshal(cfg)
	if err != nil {
		return nil, errcode.ErrInternal
	}
	if err = s.settings.repo.SetMany(ctx, map[string]string{agentPolicyKey: string(data)}, actor); err != nil {
		return nil, err
	}
	adminAudit(ctx, s.settings.audit, actor, "settings.agent", model.AdminAuditTargetSettings, 0, map[string]any{"enabled": cfg.Enabled, "default_model": cfg.DefaultModel, "allowed_models": cfg.AllowedModels, "prompt_changed": cfg.SystemPrompt != view.SystemPrompt})
	view.AgentPolicy = cfg
	return view, nil
}

func allowed(cfg model.AgentPolicy, key string) bool {
	return len(cfg.AllowedModels) == 0 || slices.Contains(cfg.AllowedModels, key)
}

// 每个用户只看到其 New API 分组已有权限的模型。首项是未手动指定时的默认值。
func (s *AgentPolicyService) List(ctx context.Context) ([]model.AgentModelView, error) {
	cfg, err := s.load(ctx)
	if err != nil {
		return nil, err
	}
	if !cfg.Enabled {
		return []model.AgentModelView{}, nil
	}
	models, err := s.catalog.List(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]model.AgentModelView, 0, len(models))
	for _, m := range models {
		if !allowed(cfg, m.Key) {
			continue
		}
		if m.Key == cfg.DefaultModel {
			out = slices.Insert(out, 0, m)
		} else {
			out = append(out, m)
		}
	}
	return out, nil
}

// 已有会话也要重新检查策略；网关分组权限仍由执行时的模型快照校验。
func (s *AgentPolicyService) Check(ctx context.Context, key string) (string, error) {
	cfg, err := s.load(ctx)
	if err != nil {
		return "", err
	}
	if !cfg.Enabled {
		return "", errcode.ErrAgentUnavailable
	}
	if !allowed(cfg, key) {
		return "", errcode.ErrAgentModelNA
	}
	return cfg.SystemPrompt, nil
}
