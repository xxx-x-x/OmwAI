import { Link } from "react-router";
import {
  ArrowUpRight,
  AudioLines,
  Blocks,
  Box,
  Brush,
  ChartNoAxesCombined,
  Clapperboard,
  CodeXml,
  FileText,
  Gamepad2,
  Globe,
  Grid2X2,
  Image,
  Layers,
  Map,
  MessagesSquare,
  MonitorPlay,
  Palette,
  Search,
  Sparkles,
  TestTubeDiagonal,
  TrendingUp,
  Video,
  type LucideIcon,
} from "lucide-react";
import { categories, entries, searchEntries } from "./directory";
import { Button } from "@/components/ui/button";

type Entry = (typeof entries)[number];
const groups: Record<string, LucideIcon> = {
  策划与制作: FileText,
  叙事与角色: MessagesSquare,
  数值与经济: ChartNoAxesCombined,
  概念与二维: Brush,
  像素工坊: Grid2X2,
  动作与特效: Clapperboard,
  地图与关卡: Map,
  三维资产: Box,
  界面与体验: Layers,
  声音与配音: AudioLines,
  代码与运行时: CodeXml,
  组装与试玩: Gamepad2,
  测试与优化: TestTubeDiagonal,
  本地化与发行: Globe,
  运营与迭代: TrendingUp,
};
const output = { script: "AI 文本", image: "AI 图片", audio: "AI 音频", video: "AI 视频" };
const featured = [
  ["游戏策划案 GDD", "042-game_concept"],
  ["像素画素材", "040-minimal_illustration"],
  ["角色三视图", "045-western_fantasy"],
  ["精灵动画", "034-stop_motion"],
  ["游戏音效", "021-neon_punk"],
  ["地图关卡", "022-hard_scifi"],
].map(([name, cover]) => ({ entry: entries.find((item) => item.name === name)!, cover }));

function ToolLink({ entry }: { entry: Entry }) {
  const Icon = entry.tool
    ? (groups[entry.title] ?? Sparkles)
    : ((
      {
        真像素转换: Palette,
        精灵动画: Clapperboard,
        地图关卡: Map,
        游戏音效: AudioLines,
        试玩与导出: MonitorPlay,
      } as Record<string, LucideIcon>
    )[entry.mode] ?? Blocks);
  const tone = entry.tool
    ? {
      image: "text-status-success",
      script: "text-foreground",
      video: "text-credit",
      audio: "text-primary",
    }[entry.tool.kind]
    : "text-primary";
  return (
    <Link
      to={entry.href}
      className="group flex min-h-20 min-w-0 items-center gap-3 rounded-lg border border-chrome-border bg-chrome px-3 py-3 hover:border-foreground/25 hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className={`grid size-10 shrink-0 place-items-center rounded-lg bg-muted ${tone}`}>
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium break-words">{entry.name}</div>
        <div className="mt-1 text-xs text-muted-foreground">
          {entry.tool ? output[entry.tool.kind] : "本地编辑"}
        </div>
      </div>
      <ArrowUpRight className="size-4 shrink-0 text-muted-foreground opacity-50 group-hover:opacity-100" />
    </Link>
  );
}

export function Gallery({
  query,
  setQuery,
  category,
  setCategory,
}: {
  query: string;
  setQuery: (value: string) => void;
  category: string;
  setCategory: (value: string) => void;
}) {
  const matches = searchEntries(query, category);
  return (
    <section className="space-y-5" aria-label="游戏工具广场">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-xl font-semibold">
          游戏 AI 工具{" "}
          <span
            aria-live="polite"
            className="ml-1 text-sm font-normal text-muted-foreground tabular-nums"
          >
            {matches.length}
          </span>
        </h2>
        <label className="flex w-full items-center gap-2 rounded-full border border-chrome-border bg-chrome px-4 py-2 focus-within:ring-2 focus-within:ring-ring sm:w-72">
          <Search className="size-4 text-muted-foreground" />
          <input
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            type="search"
            aria-label="搜索游戏工具"
            placeholder="搜索像素、音效、策划…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      <nav aria-label="工具分类" className="flex flex-wrap gap-1">
        {categories.map((name) => (
          <button
            type="button"
            key={name}
            aria-pressed={category === name}
            onClick={() => setCategory(name)}
            className="rounded-full px-3 py-1.5 text-sm text-muted-foreground hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-foreground aria-pressed:text-background"
          >
            {name}
          </button>
        ))}
      </nav>
      {category === "全部" && !query.trim() && (
        <div aria-label="常用入口" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {featured.map(({ entry, cover }) => {
            const Icon = entry.tool
              ? { script: FileText, image: Image, audio: AudioLines, video: Video }[entry.tool.kind]
              : groups[entry.title];
            return (
              <Link
                key={entry.key}
                to={entry.href}
                className="group min-w-0 rounded-lg focus-visible:ring-2 focus-visible:ring-ring"
              >
                <img
                  src={`/presets/style/${cover}.webp`}
                  alt=""
                  className="aspect-[8/5] w-full rounded-lg object-cover group-hover:opacity-90"
                />
                <div className="mt-2 flex items-center gap-2 text-sm font-medium">
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  {entry.name}
                </div>
              </Link>
            );
          })}
        </div>
      )}
      {!matches.length && (
        <div className="flex flex-wrap items-center justify-center gap-3 py-10 text-muted-foreground">
          没有匹配的工具
          <Button
            variant="outline"
            onClick={() => {
              setCategory("全部");
              setQuery("");
            }}
          >
            清除筛选
          </Button>
        </div>
      )}
      {categories.slice(1).map((name) => {
        const items = matches.filter((item) => item.title === name);
        if (!items.length) return null;
        return (
          <section key={name} className="space-y-3 pt-3">
            <h3 className="font-semibold">{name}</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {items.map((entry) => (
                <ToolLink key={entry.key} entry={entry} />
              ))}
            </div>
          </section>
        );
      })}
    </section>
  );
}

export function Related({ entry }: { entry: Entry }) {
  const items = entries.filter(
    (item) => item !== entry && (item.title === entry.title || !item.tool),
  );
  return (
    <nav aria-label="相关工具" className="flex flex-wrap items-center gap-2 border-t pt-5">
      <span className="mr-2 text-sm text-muted-foreground">相关工具</span>
      {items.map((item) => (
        <Link
          key={item.key}
          to={item.href}
          className="rounded-full bg-muted px-3 py-1.5 text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          {item.name}
        </Link>
      ))}
    </nav>
  );
}
