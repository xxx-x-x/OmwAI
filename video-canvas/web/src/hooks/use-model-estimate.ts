import { useEffect, useState } from "react";
import { estimateModel } from "@/api/model";
import { platformEnabled } from "@/utils/auth/platform";

/** 输入内容变化立即隐藏旧报价；按单任务预估，批量生成按实际拆分数量合计。 */
export function useModelEstimate(model?: string, input?: Record<string, unknown>, count = 1) {
  const key = platformEnabled && model && input ? JSON.stringify(input) : undefined;
  const [result, setResult] = useState<{ model: string; key: string; credits?: number }>();
  useEffect(() => {
    if (!model || !key) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const credits = await estimateModel(model, JSON.parse(key), controller.signal).catch(
        () => undefined,
      );
      if (!controller.signal.aborted) setResult({ model, key, credits });
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [model, key]);
  return result && result.key === key && result.model === model && result.credits !== undefined
    ? result.credits * count
    : undefined;
}
