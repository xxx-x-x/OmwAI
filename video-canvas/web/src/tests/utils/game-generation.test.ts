import { test, expect, spyOn } from "bun:test";
import service from "@/utils/requests/service";
import { useCreditsStore } from "@/store/credits";
import { createCanvas } from "@/api/canvas";
import { submitCanvasTasks } from "@/utils/tasks/gateway";
import { defaultCapabilities } from "@/utils/admin/model-template";
import { evaluateSend } from "@/utils/conversation/submission";
import { tools } from "@/pages/game/catalog";
import { appendAssets, paramsForRefs, runGeneration } from "@/pages/game/generation";
import type { ModelInfo } from "@/api/model/type";

const model: ModelInfo = {
  key: "art",
  label: "绘图",
  kind: "image",
  capabilities: defaultCapabilities("image"),
  pricing: { billing: "per_call", unit: 3 },
};
const asset = {
  kind: "image" as const,
  id: "12",
  byteSize: 50,
  url: "/files/12",
  fileName: "角色.png",
};
test("资产真实 ID、模型参数和生成数量同时进入画布与任务请求", async () => {
  const refs = appendAssets(model, [], [asset]);
  const tool = tools.find((item) => item.kind === "image")!;
  const send = evaluateSend({
    model,
    refs,
    text: "原创场景",
    params: { count: 2 },
    sending: false,
    available: 100,
  });
  let node = "";
  const result = await runGeneration(
    { tool, title: "测试", model, send, refs },
    async (data) => {
      node = data.graph.nodes[0].id;
      expect(data.graph.nodes[0].data).toMatchObject({
        params: { images: [12], count: 2 },
        model: "art",
      });
      return { id: "abc" };
    },
    async (request) => {
      expect(request).toMatchObject({
        model_id: "art",
        kind: "image",
        canvas_id: "abc",
        node_id: node,
        node_ids: [node, node],
        input: { prompt: "原创场景", count: 2, images: [12] },
      });
      return [
        { node_id: node, task: { id: 123 } },
        { node_id: node, error: { message: "余额不足" } },
      ];
    },
  );
  expect(result).toEqual({ canvas: "abc", ids: ["123"], errors: ["余额不足"] });
});
test("重复引用、错误类型、非法 ID 在提交前拦截", () => {
  expect(() => appendAssets(model, [], [asset, asset])).toThrow();
  expect(() => appendAssets(model, [], [{ ...asset, kind: "audio" }])).toThrow();
  expect(() => appendAssets(model, [], [{ ...asset, id: "NaN" }])).toThrow();
});

test("添加参考后切换兼容模式，通过正式客户端提交画布和带幂等键的任务", async () => {
  const refs = appendAssets(model, [], [asset]);
  const params = paramsForRefs(model, { op: "t2i" }, refs);
  const video: ModelInfo = { ...model, kind: "video", capabilities: defaultCapabilities("video") };
  expect(paramsForRefs(video, { op: "t2v" }, refs).op).toBeOneOf(["i2v", "omni"]);
  const send = evaluateSend({ model, refs, text: "角色", params, available: 100, sending: false });
  expect(send.input.op).toBe("i2i");
  expect(send.canSend).toBe(true);
  const refresh = spyOn(useCreditsStore.getState(), "refresh").mockResolvedValue(undefined);
  const post = spyOn(service, "post")
    .mockResolvedValueOnce({ id: "42", graph: { nodes: [], edges: [] } })
    .mockResolvedValueOnce({ items: [{ node_id: "node", error: { message: "模拟拒绝" } }] });
  try {
    const result = await runGeneration(
      { model, refs, send, title: "测试", tool: tools.find((item) => item.kind === "image")! },
      createCanvas,
      submitCanvasTasks,
    );
    expect(post.mock.calls[0][0]).toBe("/canvas");
    expect(post.mock.calls[1]).toMatchObject([
      "/generation-tasks",
      { canvas_id: "42", input: { images: [12] } },
      { headers: { "Idempotency-Key": expect.any(String) } },
    ]);
    expect(result.errors).toEqual(["模拟拒绝"]);
    expect(refresh).toHaveBeenCalledTimes(1);
  } finally {
    refresh.mockRestore();
    post.mockRestore();
  }
});
