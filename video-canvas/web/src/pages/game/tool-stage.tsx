import { useState, type ReactNode } from "react";
import { ArrowUpLeft, FileText, ImageIcon, Film, AudioLines, Loader2 } from "lucide-react";
import { Segmented } from "@/components/home/segmented";
import type { Tool } from "./catalog";

function starters(tool: Tool) {
  if (tool.name === "游戏策划案 GDD")
    return [
      [
        "核心循环",
        "设计一款单局 5 分钟的海岛经营游戏，围绕探索、采集、建造与解锁新岛屿形成核心循环。",
      ],
      ["关卡节奏", "为一款重力翻转解谜游戏规划前 10 关，逐关定义新机制、过关目标和失败反馈。"],
      [
        "制作计划",
        "为两人团队制定四周可交付的像素农场游戏原型，列出玩法范围、美术清单和验收标准。",
      ],
    ];
  const samples = {
    image: [
      ["像素幻想", "俯视角，16 色限定色板，清晰像素边缘，统一左上方光源。"],
      ["手绘冒险", "手绘水彩质感，柔和轮廓，青绿与暖金配色。"],
    ],
    video: [
      ["循环演示", "固定机位，动作自然循环，首尾姿态一致。"],
      ["动态展示", "横向跟随镜头，环境分层运动，主体始终清晰。"],
    ],
    audio: [
      ["复古街机", "短促的 8 位合成器音色，起音清晰，快速衰减。"],
      ["自然质感", "木质敲击与细碎回声，轻巧克制，无背景音乐。"],
    ],
    script: [
      ["独立游戏", "以探索废弃空间站的单人解谜游戏为背景，优先考虑小团队可实现性。"],
      ["多人协作", "以两人合作修复浮空城市为背景，突出角色分工与协作反馈。"],
    ],
  };
  return samples[tool.kind].map(([title, body]) => [title, `${tool.name}：${body}`]);
}

export function ToolStage({
  tool,
  ready,
  loading,
  onStart,
  manuscript,
  children,
}: {
  tool: Tool;
  ready: boolean;
  loading: boolean;
  onStart: (text: string) => void;
  manuscript: ReactNode;
  children: ReactNode;
}) {
  const [view, setView] = useState<"result" | "draft">("result");
  const Icon = { script: FileText, image: ImageIcon, video: Film, audio: AudioLines }[tool.kind];
  return (
    <section
      aria-label={`${tool.name}工作区`}
      className="bg-chrome ring-chrome-border flex min-h-96 min-w-0 flex-col overflow-hidden rounded-[28px] shadow-sm ring-1 backdrop-blur-xl lg:h-[clamp(30rem,calc(100svh-12rem),58rem)]"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-chrome-border p-4">
        <Segmented<"result" | "draft">
          variant="chrome"
          label="工作区视图"
          options={[
            { value: "result", label: "生成结果" },
            { value: "draft", label: "项目文稿" },
          ]}
          value={view}
          onChange={setView}
        />
        <Icon className="mr-1 size-4 shrink-0 text-muted-foreground" aria-hidden />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto overscroll-contain p-4 sm:p-6">
        {view === "draft" ? (
          manuscript
        ) : ready ? (
          children
        ) : loading ? (
          <div
            role="status"
            className="m-auto flex items-center gap-2 text-sm text-muted-foreground"
          >
            <Loader2 className="size-4 animate-spin" />
            正在生成{tool.name}
          </div>
        ) : (
          <div className="m-auto w-full max-w-md py-5">
            <div className="mb-5 flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-muted text-beam">
                <Icon className="size-5" />
              </span>
              <div>
                <h2 className="text-base font-semibold">{tool.name}</h2>
                <p className="text-xs text-muted-foreground">创作灵感</p>
              </div>
            </div>
            <div className="divide-y divide-chrome-border border-y border-chrome-border">
              {starters(tool).map(([title, body]) => (
                <button
                  key={title}
                  type="button"
                  onClick={() => onStart(body)}
                  className="group flex w-full items-center gap-4 px-2 py-4 text-left hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{title}</span>
                    <span className="mt-1 block text-[13px] leading-6 text-muted-foreground">
                      {body}
                    </span>
                  </span>
                  <ArrowUpLeft className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
