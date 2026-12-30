import { expect, test } from "bun:test";
import { adjustRange, peakDb, trimWav } from "@/pages/sound/trim";

test("拖动边界保留至少一帧，并限制淡入淡出长度", () => {
  const next = adjustRange([0, 1, 0.5, 0.3], 0, 2, 8000, 1);
  expect(next[0]).toBe(7999 / 8000);
  expect(next[2]).toBeCloseTo(1 / 8000, 8);
  expect(next[3]).toBeCloseTo(1 / 8000, 8);
  expect(adjustRange(next, 1, 0, 8000, 1)[1]).toBe(1);
});

test("削波前取所有声道绝对峰值，静音不产生 NaN", () => {
  expect(peakDb([new Float32Array([0.2]), new Float32Array([-2])])).toBeCloseTo(6.02);
  expect(peakDb([new Float32Array(2)])).toBe(-Infinity);
});

test("声音设计只反向选区，按分贝增益并限制峰值", () => {
  const channels = [new Float32Array([0, 0.25, -1, 0])];
  const wav = new DataView(trimWav(channels, 8000, 1 / 8000, 3 / 8000, 0, 0, 6, true));
  expect(wav.getInt16(44, true)).toBe(-32767);
  expect(wav.getInt16(46, true)).toBe(Math.trunc(32767 * 0.25 * 10 ** 0.3));
  expect(() => trimWav(channels, 8000, 0, 3 / 8000, 0, 0, NaN)).toThrow();
});

test("剪辑 WAV 保留左右声道、按范围取样，淡入淡出两端归零", () => {
  const channels = [new Float32Array(8000).fill(0.5), new Float32Array(8000).fill(-0.5)];
  const wav = new DataView(trimWav(channels, 8000, 0.25, 0.75, 0.1, 0.1));
  expect(wav.getUint16(22, true)).toBe(2);
  expect(wav.getUint32(40, true)).toBe(16000);
  expect(wav.getInt16(44, true)).toBe(0);
  expect(wav.getInt16(4044, true)).toBeGreaterThan(16000);
  expect(wav.getInt16(4046, true)).toBeLessThan(-16000);
  expect(wav.getInt16(wav.byteLength - 2, true)).toBe(0);
  expect(() => trimWav(channels, 8000, 1, 0, 0, 0)).toThrow();
});
import { emptyTimeline } from "@/components/timeline-editor/model";
import { editingGraph, mergeMedia } from "@/pages/editing/project";
import { runGeneration } from "@/pages/game/generation";
import { defaultCapabilities } from "@/utils/admin/model-template";
import { evaluateSend } from "@/utils/conversation/submission";
import type { ModelInfo } from "@/api/model/type";

test("音效请求使用音频模型和独立画布名称", async () => {
  const model: ModelInfo = {
    kind: "audio",
    key: "fx",
    label: "音效",
    pricing: { billing: "per_call", unit: 1 },
    capabilities: defaultCapabilities("audio"),
  };
  const send = evaluateSend({
    model,
    text: "雨滴",
    params: {},
    refs: [],
    available: 10,
    sending: false,
  });
  const result = await runGeneration(
    {
      studio: "音效",
      tool: { name: "环境声", kind: "audio", title: "音效", delivery: "" },
      title: "雨滴",
      model,
      send,
      refs: [],
    },
    async (data) => {
      expect(data.title).toBe("音效 · 雨滴");
      expect(data.graph.nodes[0].data).toMatchObject({ kind: "audio", prompt: "雨滴" });
      return { id: "9" };
    },
    async (request) => [{ node_id: request.node_id!, task: { id: "10" } }],
  );
  expect(result.ids).toEqual(["10"]);
});

test("剪辑项目保留五轨、素材引用和剪辑节点连接，重复导入更新地址", () => {
  const image = { assetId: "11", label: "场景", kind: "image" as const, url: "/old" };
  const media = mergeMedia(
    [image],
    [
      { ...image, url: "/new" },
      { ...image, assetId: "12", kind: "audio" },
    ],
  );
  expect(media).toHaveLength(2);
  const timeline = emptyTimeline();
  const graph = editingGraph("cut", timeline, media);
  expect(graph.nodes).toHaveLength(3);
  expect(graph.nodes[0].data).toMatchObject({ kind: "cut", timeline });
  expect(graph.nodes[1].data).toMatchObject({ assetId: "11", src: "/new" });
  expect(graph.edges.map((edge) => edge.target)).toEqual(["cut", "cut"]);
});
