import { Link } from "react-router";
import {
  ArrowUpLeft,
  ArrowUpRight,
  CloudRain,
  Footprints,
  MousePointerClick,
  Radio,
  Wind,
  SlidersHorizontal,
  Scissors,
  Clapperboard,
  ListMusic,
} from "lucide-react";

const tools = [
  {
    name: "多轨工作台",
    detail: "音轨分层、效果、频谱",
    icon: ListMusic,
    href: "/sound?tool=multitrack",
  },
  {
    name: "本地合成",
    detail: "频率、时长、噪声",
    icon: SlidersHorizontal,
    href: "/sound?tool=local",
  },
  {
    name: "声音设计",
    detail: "波形裁剪、三段均衡、实时试听",
    icon: Scissors,
    href: "/sound?tool=trim",
  },
  { name: "剪辑工作室", detail: "多轨配音、视频合成", icon: Clapperboard, href: "/editing" },
];

const examples = [
  {
    name: "环境氛围",
    icon: CloudRain,
    text: "夜雨落在玻璃窗上，远处偶尔传来车辆驶过的声音，近景雨滴清晰，背景安静，无人声。",
  },
  {
    name: "动作拟音",
    icon: Footprints,
    text: "一串轻快的脚步经过木地板，鞋底触地和木板轻响有层次，最后停下。",
  },
  {
    name: "界面反馈",
    icon: MousePointerClick,
    text: "一次干净短促的确认提示音，清脆玻璃质感，柔和收尾，无环境底噪。",
  },
  {
    name: "镜头转场",
    icon: Wind,
    text: "快速掠过镜头的风切声，从左向右移动，先近后远，尾部自然衰减。",
  },
  {
    name: "科幻机械",
    icon: Radio,
    text: "小型机器人启动，继电器咔哒两声后伺服电机逐渐加速，低频轻微震动。",
  },
];

export function SoundShelf({
  showExamples = true,
  disabled,
  onPick,
}: {
  showExamples?: boolean;
  disabled: boolean;
  onPick: (text: string) => void;
}) {
  return (
    <>
      <nav
        aria-label="音效工具"
        className="mx-auto mt-5 grid max-w-270 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {tools.map(({ name, detail, href, icon: Icon }) => (
          <Link
            key={href}
            to={href}
            className="group flex min-w-0 items-center gap-3 rounded-lg bg-chrome p-4 ring-1 ring-chrome-border hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted">
              <Icon className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{name}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{detail}</span>
            </span>
            <ArrowUpRight className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
          </Link>
        ))}
      </nav>
      <section hidden={!showExamples} className="mt-10 md:mt-12">
        <h2 className="mb-4 text-[17px] font-semibold">场景灵感</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {examples.map(({ name, icon: Icon, text }) => (
            <button
              key={name}
              type="button"
              title={`填入${name}描述`}
              disabled={disabled}
              onClick={() => onPick(text)}
              className="group flex flex-col gap-3 rounded-2xl bg-card p-4 text-left ring-1 ring-chrome-border hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <span className="flex w-full items-center gap-2 text-sm font-medium">
                <Icon className="size-4 text-beam" />
                {name}
                <ArrowUpLeft className="ml-auto size-4 text-muted-foreground group-hover:text-foreground" />
              </span>
              <span className="text-[13px] leading-6 text-muted-foreground">{text}</span>
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
