import { expect, test } from "bun:test";
import { radarEntries, type RadarEdition } from "@/constants/model-radar";
import { cases, templates, promotions, draftAction } from "@/constants/home-discovery";

test("创作精选的专题指向有效条目，封面与提示词齐全", async () => {
  const items = [...cases, ...templates];
  expect(cases.length).toBe(8);
  expect(templates.length).toBe(4);
  expect(promotions.length).toBe(3);
  for (const promo of promotions) expect(items).toContain(promo.item);
  for (const item of items) {
    expect(item.prompt.trim()).not.toBe("");
    expect(await Bun.file(`public${item.cover}`).exists()).toBe(true);
  }
});

test("只在已有不同草稿时请求确认，不允许空白回填", () => {
  expect(draftAction("原文", "  ")).toBe("disabled");
  expect(draftAction(" ", "新文")).toBe("fill");
  expect(draftAction("原文", "原文")).toBe("fill");
  expect(draftAction("原文", "新文")).toBe("confirm");
});

test("风向标只用已接入模型，缺榜单不编排名，缺成组样片不展示同题对比", () => {
  const available = [{ key: "a" }, { key: "b" }, { key: "c" }, { key: "d" }];
  expect(radarEntries(available).entries.map((entry) => entry.model.key)).toEqual(["a", "b", "c"]);
  expect(radarEntries(available).source).toBeUndefined();
  const edition: RadarEdition = {
    source: { url: "https://example.org", name: "测试榜", date: "2026-12-01", task: "文生视频" },
    prompt: "海面",
    samples: ["x", "b", "a"].map((key, index) => ({
      key,
      rank: index + 1,
      poster: `/${key}.webp`,
      video: `/${key}.mp4`,
    })),
  };
  const result = radarEntries(available, edition);
  expect(result.entries.map((entry) => entry.sample?.rank)).toEqual([2, 3]);
  expect(result.prompt).toBe("海面");
  edition.samples[1]!.video = "";
  expect(radarEntries(available, edition).prompt).toBeUndefined();
  expect(radarEntries([], edition).entries).toHaveLength(0);
});
