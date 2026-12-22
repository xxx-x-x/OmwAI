import service from "@/utils/requests/service";
import type { ModelInfo } from "./type";

/**
 * 获取模型清单；后端缺失的 capabilities 子项补成空值，下游可以放心遍历
 * @param kind 模型类型
 * @returns 模型列表
 */
export const getModels = async (kind: string): Promise<ModelInfo[]> => {
  const list = await service.get<ModelInfo[] | null>("/models", { kind });
  return (list ?? []).map((item) => ({
    ...item,
    capabilities: {
      ...item.capabilities,
      refs: item.capabilities?.refs ?? {
        image: { on: false, max: 0, max_mb: 0 },
        video: { on: false, max: 0, max_mb: 0 },
        audio: { on: false, max: 0, max_mb: 0 },
      },
      prompt: item.capabilities?.prompt ?? { max_length: 20000 },
    },
  }));
};

/**
 * 单个创作任务的网关预估，不支持估价时由生成界面回退为网关结算提示。
 * @param model 创作模型 key
 * @param input 与任务提交相同的输入
 * @param signal 参数变化时取消过期请求
 * @returns 原始 quota，缺少有效金额时为 undefined
 */
export async function estimateModel(
  model: string,
  input: Record<string, unknown>,
  signal?: AbortSignal,
) {
  const data = await service.post<{ credits: number }>(
    "/models/estimate",
    { model, input },
    { silent: true, signal },
  );
  return Number.isFinite(data?.credits) && data.credits >= 0 ? data.credits : undefined;
}
