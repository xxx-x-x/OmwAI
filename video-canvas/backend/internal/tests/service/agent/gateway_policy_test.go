package agent_test

import (
	"context"
	"strings"
	"testing"

	"video-canvas/internal/model"
	"video-canvas/internal/pkg/errcode"
	"video-canvas/internal/provider"
	"video-canvas/internal/service"
	. "video-canvas/internal/service/agent"
)

type policyStore map[string]string

func (s policyStore) GetAll(context.Context) (map[string]string, error) { return s, nil }
func (s policyStore) SetMany(_ context.Context, values map[string]string, _ uint64) error {
	for k, v := range values {
		s[k] = v
	}
	return nil
}

func TestGatewayAgentPolicy(t *testing.T) {
	ctx := context.Background()
	e := newBridgeEnv(t)
	e.reg.models = append(e.reg.models, provider.ModelInfo{Key: "other", Kind: "agent", Label: "Other"})
	store := policyStore{}
	policy := service.NewAgentPolicy(service.NewSettingsService(store, nil), NewRegistryAgentModels(e.reg))
	initial, err := policy.Admin(ctx)
	if err != nil || !initial.Enabled || len(initial.Models) != 2 {
		t.Fatalf("initial: %+v %v", initial, err)
	}
	cfg := model.AgentPolicy{Enabled: true, DefaultModel: "other", SystemPrompt: "Use short sentences."}
	if _, err = policy.Update(ctx, 3, cfg); err != nil {
		t.Fatal(err)
	}
	models, err := policy.List(ctx)
	if err != nil || len(models) != 2 || models[0].Key != "other" {
		t.Fatalf("default: %+v %v", models, err)
	}
	cfg.AllowedModels = []string{"claude"}
	if _, err = policy.Update(ctx, 3, cfg); err == nil {
		t.Fatal("accepted excluded default")
	}
	cfg.AllowedModels = []string{"seedream"}
	cfg.DefaultModel = ""
	if _, err = policy.Update(ctx, 3, cfg); err == nil {
		t.Fatal("accepted image model")
	}
	cfg.AllowedModels = []string{"claude"}
	if _, err = policy.Update(ctx, 3, cfg); err != nil {
		t.Fatal(err)
	}
	bridge := NewAgentBridge(BridgeDeps{Agent: NewAgentService(AgentDeps{Policy: policy, Models: NewRegistryAgentModels(e.reg)}), Registry: e.reg, Secrets: fakeSecrets{"channel:ch1": "test"}})
	rc := platformCtx(1, "all")
	setup, err := bridge.PrepareRun(ctx, rc, PrepareRequest{})
	if err != nil || !strings.HasSuffix(setup.SystemPrompt, cfg.SystemPrompt) || setup.SystemPrompt == cfg.SystemPrompt {
		t.Fatalf("missing combined system prompt: %v", err)
	}
	rc.ModelKey = "other"
	if _, err = bridge.PrepareRun(ctx, rc, PrepareRequest{}); err != errcode.ErrAgentModelNA {
		t.Fatalf("excluded model: %v", err)
	}
	e.reg.models = e.reg.models[2:]
	if list, err := bridge.AgentModels(ctx); err != nil || len(list) != 0 {
		t.Fatalf("user group restriction lost: %v %v", list, err)
	}
	cfg.Enabled = false
	if _, err = policy.Update(ctx, 3, cfg); err != nil {
		t.Fatal(err)
	}
	rc.ModelKey = "claude"
	if err = bridge.ProxyModelPlatform(ctx, rc, nil, nil, nil); err != errcode.ErrAgentUnavailable {
		t.Fatalf("cached session still usable: %v", err)
	}
}
