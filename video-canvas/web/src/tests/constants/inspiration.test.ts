import { expect, test } from "bun:test";
import { gallery, templates, selectItems, publishedCatalog } from "@/constants/inspiration";

test("后台接管后不回退静态数据，精选按位置排列且不重复", () => {
  const empty = publishedCatalog([]);
  expect(selectItems(0, "", "", [], empty)).toEqual([]);
  const row = {
    name: "摄影",
    category: "城市",
    tags: "山水",
    prompt: "夜色",
    subject: "",
    cover: "",
    source: "",
    author: "",
    sort: 0,
    views: 0,
    remixes: 0,
    status: "published",
  };
  const catalog = publishedCatalog(
    [3, 1, 2, 0].map((slot) => ({ ...row, key: String(slot), slot })),
  );
  expect(catalog.featured.map((item) => item.id)).toEqual(["1", "2", "3"]);
  expect(selectItems(0, "", "", [], catalog).map((item) => item.id)).toEqual(["0"]);
  expect(selectItems(0, "山水", "", [], catalog)).toHaveLength(4);
});
import { parseCases } from "@/utils/inspiration-import";

test("上游编号去重，保留来源和标签，拒绝跨目录图片", () => {
  const sample = {
    id: 45,
    title: "海报",
    prompt: "画面",
    category: "Poster",
    image: "/images/case45.jpg",
    styles: ["Design"],
    scenes: [],
    sourceLabel: "作者",
    sourceUrl: "https://example.com",
  };
  const rows = parseCases({ cases: [sample, sample] });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    key: "awesome:45",
    author: "作者",
    tags: "Design",
    source: "https://example.com",
  });
  expect(() => parseCases({ cases: [{ ...sample, image: "/images/../file.jpg" }] })).toThrow();
});
import { retreat, cycle, flightDuration } from "@/utils/inspiration-motion";

test("原位转场使用数字毫秒", () => {
  expect(flightDuration(false)).toBe(240);
  expect(flightDuration(true)).toBe(168);
});

test("邻图向外退让且不超过 60px，缩略图首尾循环", () => {
  const rect = { left: 0, top: 0, width: 800, height: 500 };
  expect(retreat(rect, rect)).toEqual([0, 0]);
  expect(retreat({ ...rect, left: -800 }, rect)).toEqual([-60, 0]);
  expect(retreat({ ...rect, top: 500 }, rect)).toEqual([0, 60]);
  expect(cycle(0, -1, 4)).toBe(3);
  expect(cycle(3, 1, 4)).toBe(0);
  expect(cycle(0, -1, 1)).toBe(0);
});

test("精选和图墙不重复，搜索和分类仍能找到封面", () => {
  const first = gallery[0]!;
  expect(gallery.length).toBeGreaterThan(3);
  expect(selectItems(0, "", "", [])).toEqual(gallery.slice(3));
  expect(selectItems(0, ` ${first.name} `, first.category, [])).toContain(first);
  expect(selectItems(0, "", first.category, [])).toContain(first);
});

test("模板和作品独立收藏，空收藏不显示其他内容", () => {
  expect(selectItems(1, "", "", [])).toHaveLength(4);
  expect(selectItems(2, "", "", [])).toEqual([]);
  const selected = [gallery[0]!, templates[0]!];
  expect(
    selectItems(
      2,
      "",
      "",
      selected.map((item) => item.id),
    ),
  ).toEqual(selected);
});
