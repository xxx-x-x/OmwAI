import type { CanvasGraphDto } from "@/api/canvas/type";

export type Kind = "script" | "image" | "audio" | "video";
function group(title: string, kind: Kind, items: string, delivery: string) {
  return items.split("、").map((name) => ({ title, name, kind, delivery }));
}
export const tools = [
  ...group(
    "策划与制作",
    "script",
    "游戏策划案 GDD、核心玩法、系统设计、里程碑与工期、资产清单",
    "输出 Markdown，列明受众、核心循环、操作规则、胜负条件、资源依赖、风险、拆分任务及可执行验收。",
  ),
  ...group(
    "叙事与角色",
    "script",
    "世界观、人物关系、任务链、分支对白、NPC 记忆",
    "按角色和场景列出故事，再提供含 id、条件、台词、next 的 JSON，检查不可达分支。",
  ),
  ...group(
    "数值与经济",
    "script",
    "成长曲线、掉落概率、装备属性、合成与商店、难度模拟",
    "给出公式、参数说明、可导入 CSV 和边界验证，标明模拟假设并检查概率总和。",
  ),
  ...group(
    "概念与二维",
    "image",
    "角色三视图、立绘、表情组、道具、场景、无缝纹理、分层背景",
    "绘制原创游戏美术资产，统一视角、光源、比例和配色，不加文字或水印。",
  ),
  ...group(
    "像素工坊",
    "image",
    "像素画素材、像素角色、像素建筑、像素道具、像素地形",
    "低分辨率像素画，统一网格、有限色板、无平滑和渐变，干净纯色背景。",
  ),
  ...group(
    "动作与特效",
    "image",
    "八方向精灵图、行走序列帧、待机序列帧、粒子图集",
    "等距矩形精灵图集，每格同尺寸、同锚点、连续循环，边缘留白，不画网格或标注。",
  ),
  ...group(
    "动作与特效",
    "video",
    "动作参考视频、特效预演",
    "固定镜头，保持主体尺度与朝向一致，动作衔接自然，首尾可循环。",
  ),
  ...group(
    "地图与关卡",
    "script",
    "瓦片地图、随机地牢、碰撞区域、导航与出生点、谜题",
    "只输出 JSON 对象，width 为 20，height 为 11，tiles 是按行排列的一维数组，恰好 220 个整数。0 空地，1 墙体，2 唯一出生点，3 站点（至少两个）。所有站点须能从出生点沿上下左右空地到达。另附 objects 对象层和 path 可达路径。",
  ),
  ...group(
    "三维资产",
    "script",
    "Blender 建模脚本、PBR 材质脚本、UV 与重拓扑方案、骨骼绑定方案、LOD 生成脚本",
    "给出单位、轴向、面数预算和 Blender 操作步骤，脚本用 bpy，不访问外部网络，不删除场景原件，说明 GLB 导出与验证。",
  ),
  ...group(
    "界面与体验",
    "image",
    "HUD、背包界面、商店界面、技能图标、九宫格按钮",
    "原创游戏界面设计，遵循安全区、视觉层级和对比度，图标对齐，切图留白。",
  ),
  ...group(
    "声音与配音",
    "audio",
    "游戏音效、环境循环、动作拟音、角色配音",
    "游戏用干净音轨，按需求控制时长和空间感，避免削波和多余对白。",
  ),
  ...group(
    "代码与运行时",
    "script",
    "组件脚本、状态机、行为树、Shader、存档系统、联机同步、报错修复",
    "根据指定引擎和版本给出最小代码、文件路径、依赖、接入步骤和单元测试。不要假称已经运行。",
  ),
  ...group(
    "组装与试玩",
    "script",
    "对话设计游戏、场景编排、事件绑定",
    "返回纯 JSON：title 为不超过 80 字的标题，mode 只能为 delivery（顺序送达）、collect（自由收集）或 sprint（限时巡航），speed 为 80 到 500 的整数速度，seconds 为 5 到 120 的整数时限，goal 为 1 到 20 的整数目标数，巡航填 1。仅输出这些字段。",
  ),
  ...group(
    "测试与优化",
    "script",
    "Bug 复现、性能分析、内存优化、包体优化、兼容性测试",
    "以提供的构建和日志为依据，列出复现、预期、实际、测量手段、优化和回归用例，区分推断与观察。",
  ),
  ...group(
    "本地化与发行",
    "script",
    "多语言翻译、术语库、商店文案、预告片分镜、发行检查表",
    "按目标平台与语言输出交付表，保留变量和占位符，检查长度、格式与授权风险。",
  ),
  ...group(
    "运营与迭代",
    "script",
    "埋点方案、流失分析、活动设计、玩家反馈、版本日志",
    "基于提供的汇总数据给出指标定义、观察、假设、实验方案和可回滚变更清单，不虚构数据。",
  ),
];
export type Tool = (typeof tools)[number];
export function requestFor(tool: Tool, brief: string, spec: string) {
  return [tool.name, tool.delivery, spec.trim() && `项目规范：${spec.trim()}`, brief.trim()]
    .filter(Boolean)
    .join("\n");
}
export function taskGraph(tool: Tool, prompt: string, model: string, id: string): CanvasGraphDto {
  return {
    nodes: [
      {
        id,
        type: "canvas",
        position: { x: 80, y: 80 },
        data: { kind: tool.kind, label: tool.name, prompt, model },
      },
    ],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}
