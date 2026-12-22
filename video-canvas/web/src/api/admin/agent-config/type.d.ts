/** 当前管理员的 New API 语言模型 */
export interface AgentConfigModel {
  /** 网关模型标识 */
  key: string;
  /** 显示名称 */
  name: string;
}

/** 画布智能体配置 */
export interface AgentConfigDto {
  /** 是否允许使用画布智能体 */
  enabled: boolean;
  /** 空串表示自动 */
  defaultModel: string;
  /** 空数组表示全部 */
  allowedModels: string[];
  /** 追加的系统提示词，最多 4000 字符 */
  systemPrompt: string;
  /** 当前目录，可能不包含已配置的模型 */
  models: AgentConfigModel[];
}

/** 配置接口返回的原始数据 */
export interface BackendAgentConfigDto {
  /** 画布智能体开关 */
  enabled: boolean;
  /** 默认模型 */
  default_model: string;
  /** 可选模型 */
  allowed_models: string[] | null;
  /** 追加的系统提示词 */
  system_prompt: string;
  /** New API 目录 */
  models: AgentConfigModel[] | null;
}
