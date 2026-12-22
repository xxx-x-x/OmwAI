import { segmentParams } from "@/utils/drama/video-models";
import { settleAssetParams } from "@/utils/drama/start-settings";
import { expect, spyOn, test } from "bun:test";
import { estimateModel } from "@/api/model";
import service from "@/utils/requests/service";
import { findNav } from "@/pages/admin/admin-nav";
import { adminTargetPath } from "@/utils/admin/assistant/change-result";
import { defaultCapabilities } from "@/utils/admin/model-template";
import { evaluateSend } from "@/utils/conversation/submission";
import { priceLabel } from "@/utils/pricing/quote";
import { paramAspect } from "@/utils/canvas/node-frame";

const platform =
  !!process.env.VITE_OMWAI_GATEWAY_URL?.trim() &&
  process.env.VITE_OMWAI_PLATFORM_ENABLED === "true";

test("只有平台模式隐藏网关接管的后台入口，创作功能仍可访问", () => {
  expect(findNav("/admin/ai/channels")?.item.label).toBe(platform ? "modelManagement" : "channels");
  expect(adminTargetPath("model", "x")).toBe("/admin/ai/channels?model=x");
  for (const path of ["ai/plugins", "settings/email", "settings/pricing", "payment", "usage"])
    expect(!!findNav(`/admin/${path}`)).toBe(!platform);
  for (const target of ["channel", "plugin", "pricing_settings"])
    expect(!!adminTargetPath(target, "x")).toBe(!platform);
  for (const path of ["agent/skills", "drama-presets", "settings/storage", "ai/queue"])
    expect(findNav(`/admin/${path}`)).not.toBeNull();
});

test("登录模式仍检查本地余额；平台模式只保留输入校验，不把零价当作免费", () => {
  const args = {
    model: {
      key: "creative",
      label: "图片",
      kind: "image",
      capabilities: defaultCapabilities("image"),
      pricing: { billing: "per_call" as const, unit: 4 },
    },
    text: "test",
    params: {},
    refs: [],
    available: 0,
    sending: false,
  };
  expect(evaluateSend(args).canSend).toBe(platform);
  expect(evaluateSend({ ...args, text: "" }).canSend).toBe(false);
  if (platform) {
    expect(priceLabel({ billing: "per_call", unit: 0 })).toContain("网关");
    expect(priceLabel(args.model.pricing)).toContain("4 quota");
  }
});

test("平台标准 size 参数按像素尺寸还原画幅", () => {
  const caps = defaultCapabilities("image");
  caps.params = { size: { open: true, label: "尺寸", type: "enum", options: ["1536x1024"] } };
  expect(paramAspect(caps, { size: "1536x1024" })).toBe(platform ? 1.5 : null);
});

test("预估传创作 key 和完整任务输入，原样读取 quota，不把无效响应当免费", async () => {
  const input = { prompt: "test", size: "1536x1024", images: [9] };
  const post = spyOn(service, "post")
    .mockResolvedValueOnce({ credits: 123456 })
    .mockResolvedValueOnce({ credits: "0" });
  try {
    expect(await estimateModel("creative", input)).toBe(123456);
    expect(post).toHaveBeenCalledWith(
      "/models/estimate",
      { model: "creative", input },
      expect.objectContaining({ silent: true }),
    );
    expect(await estimateModel("creative", input)).toBeUndefined();
  } finally {
    post.mockRestore();
  }
});

test("平台短剧选择模型声明的尺寸和秒数，不透传本地别名", () => {
  const caps = defaultCapabilities("video");
  caps.params = {
    seconds: { open: true, type: "enum", label: "时长", options: ["4", "8", "12"] },
    size: { open: true, type: "enum", label: "尺寸", options: ["1024x1536", "1536x1024"] },
  };
  expect(segmentParams(caps, { seconds: 7, ratio: "16:9", overrides: {} })).toEqual(
    platform ? { seconds: "8", size: "1536x1024" } : {},
  );
  expect(settleAssetParams(caps, "character", { ratio: "9:16", resolution: "" })).toEqual(
    platform ? { size: "1024x1536" } : {},
  );
});
