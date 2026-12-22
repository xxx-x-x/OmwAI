package modelcfg

import (
	"encoding/json"
	"reflect"
	"strings"
	"unicode/utf8"
)

// GatewayPatch 只允许改创作站展示和能力，指针区分未提交与显式清空。
type GatewayPatch struct {
	Label        *string       `json:"label,omitempty"`
	Hint         *string       `json:"hint,omitempty"`
	Vendor       *string       `json:"vendor,omitempty"`
	Tags         *[]string     `json:"tags,omitempty"`
	Capabilities *Capabilities `json:"capabilities,omitempty"`
	Enabled      *bool         `json:"enabled,omitempty"`
	Sort         *int          `json:"sort,omitempty"`
	Reset        bool          `json:"reset,omitempty"`
}

// ParseGatewayPatch 仅校验本次提交的字段，网关原始目录不必符合本地渠道发布规则。
func ParseGatewayPatch(kind string, body []byte) (GatewayPatch, bool) {
	var p GatewayPatch
	tree, issue := decodeTree(body)
	if issue != nil || len(tree) == 0 || !utf8.Valid(body) || !json.Valid(body) {
		return p, false
	}
	for _, value := range tree {
		if value == nil {
			return p, false
		}
	}
	var issues []Issue
	checkShape("", tree, reflect.TypeOf(p), &issues)
	if len(issues) > 0 || decodeInto(body, &p) != nil {
		return p, false
	}
	if _, reset := tree["reset"]; reset {
		return p, p.Reset && len(tree) == 1
	}
	if p.Sort != nil && (*p.Sort < -1_000_000 || *p.Sort > 1_000_000) {
		return p, false
	}
	if !p.validDisplay() {
		return p, false
	}
	if c := p.Capabilities; c != nil {
		if !inStrings(Kinds, kind) || c.System != "" {
			return p, false
		}
		cfg := ModelConfig{Capabilities: *c}
		cfg.normalize()
		validateCapabilities(kind, c, &issues)
	}
	return p, len(issues) == 0
}

func (p GatewayPatch) validDisplay() bool {
	for _, s := range []*string{p.Label, p.Hint, p.Vendor} {
		if s != nil {
			*s = strings.TrimSpace(*s)
			if strings.ContainsRune(*s, 0) {
				return false
			}
		}
	}
	if p.Label != nil && (*p.Label == "" || utf8.RuneCountInString(*p.Label) > 128) {
		return false
	}
	if p.Hint != nil && utf8.RuneCountInString(*p.Hint) > maxHintLen {
		return false
	}
	if p.Vendor != nil && *p.Vendor != "" && !vendorRe.MatchString(*p.Vendor) {
		return false
	}
	if p.Tags == nil {
		return true
	}
	for i, t := range *p.Tags {
		if strings.ContainsRune(t, 0) {
			return false
		}
		(*p.Tags)[i] = strings.TrimSpace(t)
	}
	valid := true
	validateTags(*p.Tags, func(string, string) { valid = false })
	return valid
}

// EstimateParams 只规范化报价需要的生成参数，不要求草稿已经填写提示词和素材。
func EstimateParams(c Capabilities, input map[string]any) (map[string]any, []FieldError) {
	out := map[string]any{}
	for _, field := range c.Params {
		// 网关可能只返回默认值而省略枚举选项；仅校验用户主动提交的开放参数。
		v := field.Default
		if raw := input[field.Name]; field.Open && raw != nil && !isBlank(raw) {
			value, msg := normalizeParam(field.ParamField, raw)
			if msg != "" {
				return nil, []FieldError{{Field: field.Name, Message: msg}}
			}
			v = value
		}
		if v != nil {
			out[field.Name] = v
		}
	}
	return out, nil
}
