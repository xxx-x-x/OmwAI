export interface DiscoveryItem {
  title: string;
  category: string;
  cover: string;
  kind: "image" | "video";
  idea: string;
  prompt: string;
}

function work(
  asset: string,
  title: string,
  category: string,
  kind: DiscoveryItem["kind"],
  idea: string,
  prompt: string,
): DiscoveryItem {
  return { cover: `/presets/style/${asset}.webp`, title, category, kind, idea, prompt };
}

const ink = work(
  "036-chinese_ink",
  "一纸江山",
  "东方",
  "video",
  "用留白完成转场。",
  "宣纸上墨点慢慢洇开，层叠山峦从云雾中显现，镜头缓慢拉远，一叶小舟划过留白的江面。",
);
const orbit = work(
  "022-hard_scifi",
  "轨道之外",
  "幻想",
  "video",
  "用人物衬托空间站的尺度。",
  "太空站外壁，远处蓝色行星升起，舷窗映出一名宇航员，镜头沿轨道平稳推进，冷白逆光，硬科幻。",
);
const poster = work(
  "015-sixties_poster",
  "复古商品海报",
  "商业",
  "image",
  "用放射线突出商品轮廓。",
  "为【橘子汽水】设计六十年代海报，商品置于中心，放射形色块，丝网印刷颗粒，上方留出标题空间。",
);

export const cases = [
  work(
    "003-wuxia",
    "风起长亭",
    "东方",
    "video",
    "用前景遮挡揭晓人物。",
    "薄雾中的长亭，青衣侠客背向镜头。镜头沿竹林缓慢横移，竹叶掠过，露出人物侧脸，衣摆随风扬起，青绿色东方武侠电影。",
  ),
  work(
    "021-neon_punk",
    "午夜信号",
    "幻想",
    "image",
    "让反射成为第二光源。",
    "雨后的未来都市，透明车窗倒映霓虹招牌，人物侧脸与街景双重曝光，青红双色，宽银幕构图。",
  ),
  work(
    "018-healing_life",
    "晴天来信",
    "电影",
    "video",
    "用风和光线表现时间。",
    "午后阳光洒进浅色公寓，窗帘随风掀起，一封信落到木地板上。固定镜头，柔和高光，低饱和胶片。",
  ),
  work(
    "035-claymation",
    "黏土造梦局",
    "幻想",
    "image",
    "放大手工材质，缩小场景尺度。",
    "手工黏土制作的微缩面包房，圆润造型，奶黄色灯光，表面留下细微指纹，移轴微距摄影。",
  ),
  work(
    "016-hk_retro",
    "旧城放映室",
    "电影",
    "image",
    "让环境光决定年代感。",
    "九十年代港风街角，老电影院售票窗，暖黄灯箱照亮行人，粗颗粒胶片，斜向构图。",
  ),
  ink,
  orbit,
  work(
    "030-neo_chinese",
    "朱砂入梦",
    "东方",
    "image",
    "用高饱和色建立视觉中心。",
    "新中式时装大片，朱砂红长裙与灰色庭院，人物居中，圆形月门框景，漫射光，丝绸细节。",
  ),
];

export const templates = [
  poster,
  work(
    "019-youth_film",
    "青春短剧开场",
    "剧情",
    "video",
    "从动作细节进入人物。",
    "傍晚的【校园操场】，主角抱着书穿过跑道，镜头从鞋带跟拍到侧脸，逆光，青春电影色调。",
  ),
  work(
    "040-minimal_illustration",
    "极简品牌插画",
    "设计",
    "image",
    "限制色数，让轮廓更清晰。",
    "以【城市咖啡馆】为主题，用三种纯色和简洁几何轮廓绘制品牌插画，构图轻盈，保留负空间。",
  ),
  work(
    "043-chinese_myth",
    "国风奇幻片头",
    "剧情",
    "video",
    "以连续运镜揭示世界观。",
    "跟随一片金叶穿过云海，远处显现【悬空宫殿】，镜头向上抬升，日光穿透云层，东方神话史诗质感。",
  ),
];

export const promotions = [
  { label: "东方影像特辑", title: "让水墨流动起来", item: ink },
  { label: "运镜精选", title: "穿越星际", item: orbit },
  { label: "广告模板", title: "复古海报工坊", item: poster },
];

export function draftAction(current: string, next: string) {
  if (!next.trim()) return "disabled";
  return current.trim() && current !== next ? "confirm" : "fill";
}
