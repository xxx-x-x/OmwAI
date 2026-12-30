import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  AudioLines,
  FolderOpen,
  Heart,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Search,
} from "lucide-react";
import { listFolders, listLibraryItems } from "@/api/asset-library";
import type { FolderDto, LibraryItemDto } from "@/api/asset-library/type";
import { Button } from "@/components/ui/button";
import { useWaveform } from "@/components/timeline-editor/timeline/use-waveform";
import { windowPeaks } from "@/components/timeline-editor/timeline/waveform";
import { sound } from "@/utils/game";

type SoundItem = Pick<LibraryItemDto, "id" | "name" | "folderId"> & {
  asset: Pick<
    LibraryItemDto["asset"],
    "id" | "kind" | "url" | "fileName" | "mimeType" | "durationMs" | "byteSize"
  >;
};

const presets = [
  ["confirm", "界面确认", 840, 620, 100, 0],
  ["pickup", "拾取提示", 420, 1250, 220, 0],
  ["jump", "轻盈起跳", 160, 580, 300, 0.04],
  ["drive", "引擎推进", 320, 55, 800, 0.7],
  ["drop", "低频下坠", 180, 32, 1250, 0.03],
  ["sweep", "转场上扬", 90, 1760, 1600, 0.5],
] as const;

function builtins(): SoundItem[] {
  return presets.map(([slug, name, start, end, durationMs, noise]) => {
    const id = `builtin:${slug}`;
    const bytes = new Uint8Array(sound(start, end, durationMs / 1000, noise));
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 8192)
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    return {
      id,
      name,
      folderId: "builtin",
      asset: {
        id,
        kind: "audio",
        url: `data:audio/wav;base64,${btoa(binary)}`,
        fileName: `${slug}.wav`,
        mimeType: "audio/wav",
        durationMs,
        byteSize: bytes.length,
      },
    };
  });
}

export function filterSounds(
  items: readonly SoundItem[],
  query: string,
  folder: string,
  favorites: ReadonlySet<string> | null,
) {
  const term = query.trim().toLowerCase();
  return items.filter(
    ({ asset, name, folderId }) =>
      asset.kind === "audio" &&
      !!asset.url &&
      (!folder || (folderId ?? "root") === folder) &&
      (!favorites || favorites.has(asset.id)) &&
      [name, asset.fileName].some((value) => (value ?? "").toLowerCase().includes(term)),
  );
}

function readFavorites(key: string) {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(ids))
      return new Set(ids.filter((id): id is string => typeof id === "string"));
  } catch {
    return new Set<string>();
  }
  return new Set<string>();
}

function clock(seconds: number) {
  if (seconds < 10) return `${seconds.toFixed(3)} s`;
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

type Edit = (name: string, url: string, multi?: boolean) => void;
function SoundRow({
  item,
  starred,
  toggle,
  edit,
}: {
  item: SoundItem;
  starred: boolean;
  toggle: () => void;
  edit: Edit;
}) {
  const { asset } = item;
  const title = item.name || asset.fileName || "未命名音频";
  const player = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const audio = player.current;
    return () => audio?.pause();
  }, []);
  const [playing, setPlaying] = useState(false);
  const [failure, setFailure] = useState(false);
  const [requested, setRequested] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState((asset.durationMs ?? 0) / 1000);
  const builtin = item.folderId === "builtin";
  const peaks = useWaveform(builtin || requested ? asset.url : null);
  const bars = peaks ? windowPeaks(peaks, peaks.length, 0, 1000, 80) : [];
  function preview() {
    const audio = player.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    setFailure(false);
    setRequested(true);
    void audio.play().catch((reason) => {
      if (reason?.name !== "AbortError") setFailure(true);
    });
  }
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 md:grid-cols-[auto_minmax(8rem,1fr)_minmax(8rem,1.3fr)_auto_auto]">
      <audio
        ref={player}
        src={asset.url}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setFailure(true)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => {
          if (Number.isFinite(event.currentTarget.duration))
            setDuration(event.currentTarget.duration);
        }}
      />
      <Button
        variant="secondary"
        size="icon"
        aria-label={`${playing ? "暂停" : "试听"} ${title}`}
        title={playing ? "暂停" : "试听"}
        onClick={preview}
      >
        {playing ? <Pause /> : <Play />}
      </Button>
      <div className="min-w-0">
        <h3 title={title} className="truncate text-sm font-medium">
          {title}
        </h3>
        <span className={failure ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
          {failure
            ? "试听失败，请检查格式或素材权限"
            : builtin
              ? "内置 · WAV"
              : `${asset.mimeType.split("/")[1]?.toUpperCase() || "音频"} · ${(asset.byteSize / 1048576).toFixed(2)} MB`}
        </span>
      </div>
      <div
        className="relative flex h-9 min-w-0 items-center gap-px max-md:col-span-2 max-md:row-start-2"
        onPointerEnter={() => setRequested(true)}
      >
        {bars.length ? (
          bars.map((peak, index) => (
            <span
              key={index}
              className={`min-w-0 flex-1 rounded-sm ${index / 80 < time / duration ? "bg-beam" : "bg-muted-foreground/60"}`}
              style={{ height: `${Math.max(5, peak * 95)}%` }}
            />
          ))
        ) : (
          <div className="h-px w-full bg-muted-foreground/40" />
        )}
        <input
          type="range"
          aria-label={`${title} 试听位置`}
          min={0}
          max={duration || 1}
          step="any"
          value={time}
          disabled={!duration}
          onFocus={() => setRequested(true)}
          onChange={(event) => {
            if (player.current) {
              player.current.currentTime = event.target.valueAsNumber;
              setTime(event.target.valueAsNumber);
            }
          }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 focus-visible:opacity-100"
        />
      </div>
      <span className="text-right font-mono text-xs tabular-nums text-muted-foreground max-md:col-start-3 max-md:row-start-2">
        {playing ? clock(time) : duration ? clock(duration) : "--:--"}
      </span>
      <div className="flex items-center max-md:col-start-3 max-md:row-start-1">
        <Button
          size="icon"
          variant="ghost"
          title={starred ? "取消收藏" : "收藏到本机"}
          aria-label={starred ? "取消收藏" : "收藏到本机"}
          aria-pressed={starred}
          onClick={toggle}
        >
          <Heart className={starred ? "fill-beam text-beam" : ""} />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          title="声音设计"
          aria-label="声音设计"
          onClick={() => edit(title, asset.url)}
        >
          <Scissors />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          title="加入多轨"
          aria-label="加入多轨"
          onClick={() => edit(title, asset.url, true)}
        >
          <Plus />
        </Button>
      </div>
    </li>
  );
}

export function SoundLibrary({ storage, edit }: { storage: string; edit: Edit }) {
  const key = `${storage}:favorites`;
  const [favorites, setFavorites] = useState(() => readFavorites(key));
  const [samples] = useState(builtins);
  const [items, setItems] = useState<LibraryItemDto[]>([]);
  const [folders, setFolders] = useState<FolderDto[]>([]);
  const [folder, setFolder] = useState("");
  const [query, setQuery] = useState("");
  const [onlySaved, setOnlySaved] = useState(false);
  const [limit, setLimit] = useState(6);
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [saveError, setSaveError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      const directories = await listFolders();
      if (cancelled) return;
      setFolders(directories);
      let cursor = "";
      const records = new Map<string, LibraryItemDto>();
      do {
        const page = await listLibraryItems({
          kind: "audio",
          folderId: "all",
          cursor: cursor || undefined,
          limit: 100,
        });
        if (cancelled) return;
        for (const item of page.items) records.set(item.id, item);
        if (page.nextCursor === cursor) break;
        cursor = page.nextCursor;
      } while (cursor);
      setItems([...records.values()]);
      setState("ready");
    }
    void refresh().catch(() => {
      if (!cancelled) setState("error");
    });
    return () => {
      cancelled = true;
    };
  }, [retry]);
  const filtered = filterSounds(
    [...items, ...samples],
    query,
    folder,
    onlySaved ? favorites : null,
  );
  function toggle(id: string) {
    const next = new Set(favorites);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    try {
      localStorage.setItem(key, JSON.stringify([...next]));
      setFavorites(next);
      setSaveError(false);
    } catch {
      setSaveError(true);
    }
  }
  return (
    <section className="mx-auto mt-8 max-w-270" aria-label="音效素材库">
      <div className="flex flex-wrap items-center gap-2 border-b border-chrome-border pb-3">
        <h2 className="mr-auto flex items-center gap-2 text-[17px] font-semibold">
          <AudioLines className="size-5 text-beam" />
          音效素材库
          <span className="text-sm font-normal tabular-nums text-muted-foreground">
            {filtered.length}
          </span>
        </h2>
        <label className="flex h-9 min-w-0 items-center gap-2 rounded-md border border-chrome-border bg-chrome px-3 focus-within:ring-1 focus-within:ring-ring max-sm:order-last max-sm:w-full">
          <Search className="size-4 text-muted-foreground" />
          <input
            type="search"
            aria-label="搜索音效"
            placeholder="搜索名称或文件名"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(6);
            }}
          />
        </label>
        <select
          aria-label="音效文件夹"
          className="h-9 max-w-32 rounded-md bg-muted px-2 text-sm"
          value={folder}
          onChange={(event) => {
            setFolder(event.target.value);
            setLimit(6);
          }}
        >
          <option value="">全部目录</option>
          <option value="builtin">内置音效</option>
          <option value="root">根目录</option>
          {folders.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <Button
          variant="ghost"
          size="icon"
          aria-label="仅看本机收藏"
          title="仅看本机收藏"
          aria-pressed={onlySaved}
          onClick={() => {
            setOnlySaved(!onlySaved);
            setLimit(6);
          }}
        >
          <Heart className={onlySaved ? "fill-beam text-beam" : ""} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          title="刷新音效素材"
          aria-label="刷新音效素材"
          disabled={state === "loading"}
          onClick={() => {
            setState("loading");
            setRetry(retry + 1);
          }}
        >
          <RefreshCw />
        </Button>
        <Link
          className="grid size-9 place-items-center rounded-md hover:bg-muted"
          to="/assets"
          title="管理资产"
          aria-label="管理资产"
        >
          <FolderOpen className="size-4" />
        </Link>
      </div>
      {saveError && (
        <p role="alert" className="text-sm text-destructive">
          无法保存收藏，请检查本机存储权限
        </p>
      )}
      {state !== "ready" && filtered.length > 0 && (
        <p role="status" className="py-2 text-xs text-muted-foreground">
          {state === "loading" ? "正在读取个人音频…" : "个人音频读取失败，请刷新重试"}
        </p>
      )}
      {!filtered.length ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-center gap-3 py-8 text-sm text-muted-foreground"
        >
          {state === "loading"
            ? "正在读取音频素材…"
            : state === "error"
              ? "素材读取失败，请刷新重试"
              : onlySaved
                ? "没有符合条件的本机收藏"
                : query || folder
                  ? "没有匹配的音频"
                  : "个人资产库暂无音频"}
          {state === "ready" && !items.length && (
            <Link className="text-foreground underline underline-offset-4" to="/assets">
              前往资产库
            </Link>
          )}
        </div>
      ) : (
        <ul
          className="divide-y divide-chrome-border"
          onPlayCapture={(event) => {
            for (const audio of event.currentTarget.querySelectorAll("audio"))
              if (audio !== event.target) audio.pause();
          }}
        >
          {filtered.slice(0, limit).map((item) => (
            <SoundRow
              key={item.id}
              item={item}
              starred={favorites.has(item.asset.id)}
              toggle={() => toggle(item.asset.id)}
              edit={edit}
            />
          ))}
        </ul>
      )}
      {state === "ready" && filtered.length > limit && (
        <Button variant="ghost" className="w-full" onClick={() => setLimit(limit + 6)}>
          显示更多音效
        </Button>
      )}
    </section>
  );
}
