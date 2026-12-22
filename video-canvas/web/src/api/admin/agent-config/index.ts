import service from "@/utils/requests/service";
import type { AgentConfigDto, BackendAgentConfigDto } from "./type";

const endpoint = "/admin/agent/config";

function mapConfig(data: BackendAgentConfigDto): AgentConfigDto {
  return {
    enabled: data.enabled,
    defaultModel: data.default_model,
    allowedModels: data.allowed_models ?? [],
    systemPrompt: data.system_prompt,
    models: data.models ?? [],
  };
}

/**
 * 获取画布智能体配置
 * @returns 配置与管理员当前的 New API 目录
 */
export async function getAgentConfig() {
  return mapConfig(await service.get<BackendAgentConfigDto>(endpoint));
}

/**
 * 保存画布智能体配置
 * @param config 可编辑的配置项
 * @returns 服务端确认的配置与目录
 */
export async function updateAgentConfig(config: Omit<AgentConfigDto, "models">) {
  return mapConfig(
    await service.put<BackendAgentConfigDto>(endpoint, {
      enabled: config.enabled,
      default_model: config.defaultModel,
      allowed_models: config.allowedModels,
      system_prompt: config.systemPrompt,
    }),
  );
}
