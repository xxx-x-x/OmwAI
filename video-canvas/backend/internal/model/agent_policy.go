package model

type AgentPolicy struct {
	Enabled       bool     `json:"enabled"`
	DefaultModel  string   `json:"default_model"`
	AllowedModels []string `json:"allowed_models"`
	SystemPrompt  string   `json:"system_prompt"`
}

type AgentPolicyView struct {
	AgentPolicy
	Models []AgentModelView `json:"models"`
}
