import { STYLE_CATEGORIES, STYLE_PRESETS, type StylePreset } from "./presets";
import type { Entry } from "@/api/inspiration";

const covers = ["youth_film", "neon_punk", "chinese_ink"];
const featured = covers.map((id) => STYLE_PRESETS.find((item) => item.id === id)!);
export const gallery = [...featured, ...STYLE_PRESETS.filter((item) => !covers.includes(item.id))];

function template(id: string, name: string, subject: string, prompt: string) {
  const style = gallery.find((item) => item.id === id)!;
  return { ...style, id: `template:${id}`, name, subject, prompt };
}

export const templates = [
  template(
    "youth_film",
    "电影感人像",
    "一位在风中回望的旅人",
    "逆光穿过薄雾，前景用虚焦枝叶轻遮画面边缘。以 50mm 平视取景，主体放在右侧三分线，保留自然肤色与细腻胶片颗粒。",
  ),
  template(
    "neon_punk",
    "城市概念海报",
    "雨后的滨海城市",
    "用建筑剪影划分远近层次，低视点仰拍，冷青色暮光与暖红灯牌形成对照。顶部留出干净的标题区域，不生成文字。",
  ),
  template(
    "minimal_illustration",
    "旅行纸雕",
    "沿海山城的电车站",
    "采用层叠彩纸剪影，前景保留纸纤维与切边，背景逐层降低饱和度。左上角柔光，层间投下短而清晰的阴影。",
  ),
  template(
    "healing_life",
    "产品静物",
    "透明瓶装柠檬汽水",
    "单品居中，侧逆光勾勒材质，浅色无缝背景。用一片同色系道具平衡构图，保留包装比例与接触阴影。",
  ),
];

export type Inspiration = StylePreset & {
  subject?: string;
  tags?: string;
  author?: string;
  source?: string;
  slot?: number;
};
export function publishedCatalog(rows: Entry[]) {
  const items: Inspiration[] = rows
    .filter((row) => row.status === "published")
    .map((row) => ({ ...row, id: row.key }));
  const works = items.filter((item) => !item.subject);
  const spare = works.filter((item) => !item.slot);
  const featured =
    works.length < 3
      ? []
      : [1, 2, 3].map((slot) => works.find((item) => item.slot === slot) ?? spare.shift()!);
  return { gallery: works, templates: items.filter((item) => !!item.subject), featured };
}
export const sections = ["灵感广场", "提示词模板", "我的收藏"] as const;

export function selectItems(
  section: number,
  search: string,
  category: string,
  saved: string[],
  catalog: ReturnType<typeof publishedCatalog> = { gallery, templates, featured },
) {
  const query = search.trim().toLowerCase();
  let items: Inspiration[] = catalog.gallery;
  if (section === 1) items = catalog.templates;
  else if (section === 2)
    items = [...catalog.gallery, ...catalog.templates].filter((item) => saved.includes(item.id));
  else if (!query && !category) return items.filter((item) => !catalog.featured.includes(item));
  return items.filter((item) => {
    if (category && item.category !== category) return false;
    const label = STYLE_CATEGORIES.find((group) => group.id === item.category)?.label;
    return [item.name, label, item.category, item.tags, item.author, item.subject, item.prompt]
      .join(" ")
      .toLowerCase()
      .includes(query);
  });
}
