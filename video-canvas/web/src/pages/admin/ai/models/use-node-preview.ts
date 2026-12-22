import { useCallback, useState } from "react";
import type { ParamAsset } from "@/types";
import { manualRefs, type RefKey } from "@/utils/tasks/capabilities";

export function useNodePreview() {
  /** 测试节点上填的参数（字段名 -> 值），和画布节点的 params 同一形状 */
  const [testParams, setTestParams] = useState<Record<string, unknown>>({});
  /** 测试节点里选的素材，只用于展示 */
  const [testAssets, setTestAssets] = useState<Record<string, ParamAsset>>({});
  const setTestParam = useCallback((name: string, value: unknown) => {
    setTestParams((prev) => {
      const next = { ...prev };
      if (value === undefined) delete next[name];
      else next[name] = value;
      return next;
    });
  }, []);
  /** 测试节点上手动加一个参考素材（上传的素材 id 存进 params.images / videos / audios） */
  const addTestRef = useCallback((key: RefKey, assetId: string | number, asset: ParamAsset) => {
    const id = String(assetId);
    setTestParams((prev) => {
      const existing = manualRefs(prev, key).map(String);
      return { ...prev, [key]: existing.includes(id) ? existing : [...existing, id] };
    });
    setTestAssets((prev) => ({ ...prev, [id]: asset }));
  }, []);
  const removeTestRef = useCallback((key: RefKey, assetId: string | number) => {
    const id = String(assetId);
    setTestParams((prev) => {
      const rest = manualRefs(prev, key)
        .map(String)
        .filter((value) => value !== id);
      const next = { ...prev };
      if (rest.length > 0) next[key] = rest;
      else delete next[key];
      return next;
    });
    setTestAssets((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const resetPreview = useCallback(() => {
    setTestParams({});
    setTestAssets({});
  }, []);
  return { testParams, testAssets, setTestParam, addTestRef, removeTestRef, resetPreview };
}
