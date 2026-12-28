import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { Gallery } from "../../pages/game/gallery";
test("广场直接展示全部入口，筛选后不残留推荐卡片", () => {
  const render = (query: string) =>
    renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(Gallery, {
          query,
          category: "全部",
          setQuery: () => { },
          setCategory: () => { },
        }),
      ),
    );
  const all = render("");
  for (const entry of entries) expect(all).toContain(`href="${entry.href}"`);
  const filtered = render("真像素");
  expect(filtered).toContain("真像素转换");
  expect(filtered).not.toContain("角色三视图");
});
import { tools } from "../../pages/game/catalog";
import { entries, searchEntries, resolveEntry, quickTool } from "../../pages/game/directory";

test("每个 AI 任务和本地工具都有可直接打开的唯一地址", () => {
  expect(entries).toHaveLength(tools.length + 5);
  expect(quickTool.name).toBe("对话设计游戏");
  for (const item of entries) {
    const key = new URL(item.href, "https://example.org").searchParams.get("tool");
    expect(resolveEntry(key)).toBe(item);
  }
  expect(resolveEntry(null)).toBeUndefined();
  expect(resolveEntry("unknown")).toBeUndefined();
});
test("支持按分类和关键字筛选，区分 AI 生成与本地音效", () => {
  expect(searchEntries("音效", "全部").map((entry) => entry.name)).toEqual(
    expect.arrayContaining(["游戏音效", "音效合成器"]),
  );
  expect(searchEntries(" gDd ", "策划与制作").map((entry) => entry.name)).toEqual([
    "游戏策划案 GDD",
  ]);
  expect(searchEntries("真像素", "像素工坊")).toHaveLength(1);
  expect(searchEntries("真像素", "数值与经济")).toHaveLength(0);
});
