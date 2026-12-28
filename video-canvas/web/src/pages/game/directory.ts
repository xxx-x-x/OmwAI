import { tools, type Tool } from "./catalog";

export const quickTool = tools.find((tool) => tool.name === "对话设计游戏")!;
const local = [
  ["真像素转换", "像素工坊", "真像素转换", "网格还原 PNG"],
  ["精灵动画", "动作与特效", "精灵动画", "像素绘画 图集切分 Sprite Sheet"],
  ["地图关卡", "地图与关卡", "地图关卡", "瓦片编辑 碰撞检查"],
  ["音效合成器", "声音与配音", "游戏音效", "本地声音 WAV"],
  ["试玩与导出", "组装与试玩", "试玩与导出", "Phaser Unity Godot Unreal HTML"],
] as const;

function entry(name: string, title: string, mode: string, keywords: string, tool?: Tool) {
  const key = tool ? `ai:${name}` : name;
  return {
    key,
    name,
    title,
    mode,
    tool,
    href: `/game?tool=${encodeURIComponent(key)}`,
    keywords: `${name} ${title} ${keywords}`.toLowerCase(),
  };
}
export const entries = [
  ...local.map(([name, title, mode, keywords]) => entry(name, title, mode, keywords)),
  ...tools.map((tool) => entry(tool.name, tool.title, "AI 工具", tool.kind, tool)),
];
export const categories = ["全部", ...new Set(tools.map((tool) => tool.title))];
export function resolveEntry(key: string | null) {
  return entries.find((item) => item.key === key);
}
export function searchEntries(query: string, category: string) {
  const words = query.trim().toLowerCase().split(/\s+/);
  return entries.filter(
    (item) =>
      (category === "全部" || category === item.title) &&
      words.every((word) => item.keywords.includes(word)),
  );
}
