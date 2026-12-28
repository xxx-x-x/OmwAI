import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { Scissors, FolderOpen, Save, Film, Download, Loader2 } from "lucide-react";
import { getAsset } from "@/api/asset";
import type { AssetDto } from "@/api/asset/type";
import { createCanvas } from "@/api/canvas";
import { exportCanvasCut, getCutExport } from "@/api/canvas/cut-export";
import { AssetPickerDialog } from "@/components/assets/asset-picker-dialog";
import { Button } from "@/components/ui/button";
import {
  TimelineEditor,
  emptyHistory,
  emptyTimeline,
  pushHistory,
  redoHistory,
  undoHistory,
  timelineEnd,
  type EditorTimeline,
  type TimelineEditorHost,
} from "@/components/timeline-editor";
import { canvasTab, type CanvasMedia } from "@/pages/drama/workspace/final/host";
import { SaveAsset } from "@/pages/game/library";
import { useMeStore } from "@/store/me";
import {
  cutClip,
  cutClipHost,
  cutMedia,
  resolveCutExportTimeline,
} from "@/utils/canvas/cut-timeline";
import { editingGraph, mergeMedia } from "./project";

type Draft = {
  title: string;
  timeline: EditorTimeline;
  media: CanvasMedia[];
  canvas?: string;
  job?: string;
  output?: string;
};
function restore(key: string): Draft {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Array.isArray(saved?.timeline?.tracks) && Array.isArray(saved.media)) return saved;
  } catch { }
  return { title: "未命名剪辑", timeline: emptyTimeline(), media: [] };
}
export default function Editing() {
  const owner = useMeStore((state) => state.me?.id);
  return owner ? <Workspace key={owner} storage={`omwai:editing:1:${owner}`} /> : null;
}
function Workspace({ storage }: { storage: string }) {
  const [draft, setDraft] = useState(() => restore(storage));
  const { timeline, media, canvas, job, output } = draft;
  const [history, setHistory] = useState(emptyHistory<EditorTimeline>);
  const [picker, setPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [paused, setPaused] = useState(false);
  const [result, setResult] = useState<AssetDto>();
  const [storageFailed, setStorageFailed] = useState(false);
  function patch(values: Partial<Draft>) {
    setDraft((previous) => ({ ...previous, ...values }));
  }
  useEffect(() => {
    let failed = false;
    try {
      localStorage.setItem(storage, JSON.stringify(draft));
    } catch {
      failed = true;
    }
    if (failed !== storageFailed) {
      const timer = window.setTimeout(() => setStorageFailed(failed), 0);
      return () => window.clearTimeout(timer);
    }
  }, [draft, storage, storageFailed]);
  useEffect(() => {
    if (!canvas || (!job && !output)) return;
    const controller = new AbortController();
    let timer: number | undefined;
    async function check() {
      try {
        let assetId = output;
        if (job && canvas) {
          const view = await getCutExport(canvas, job, controller.signal);
          if (controller.signal.aborted) return;
          if (view.status === "failed") {
            patch({ job: undefined });
            setError("导出失败，请检查时间线后重试");
            return;
          }
          if (view.status !== "succeeded") {
            timer = window.setTimeout(check, 1500);
            return;
          }
          assetId = view.asset_id;
          if (!assetId) throw new Error("未返回成片素材");
          patch({ job: undefined, output: assetId });
          return;
        }
        if (assetId) {
          const asset = await getAsset(assetId);
          if (!controller.signal.aborted) setResult(asset);
        }
      } catch {
        if (!controller.signal.aborted) setPaused(true);
      }
    }
    void check();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [canvas, job, output, retry]);
  const host = useMemo<TimelineEditorHost>(() => {
    const used = new Set(
      timeline.tracks.flatMap((track) =>
        track.clips.map((clip) => `asset:${cutClipHost(clip)?.assetId}`),
      ),
    );
    return {
      resolve: cutMedia,
      tabs: [{ ...canvasTab(media, used), label: "项目素材", emptyText: "暂无项目素材" }],
      createClip: async (payload) => {
        const source = media.find(
          (item) => item.assetId === (payload as { assetId: string }).assetId,
        );
        if (!source) return null;
        try {
          return cutClip(await getAsset(source.assetId), source.label);
        } catch {
          setError("素材读取失败，请重新导入");
          return null;
        }
      },
    };
  }, [media, timeline]);
  function move(redo: boolean) {
    const next = (redo ? redoHistory : undoHistory)(history, timeline);
    if (next) {
      setHistory(next.history);
      patch({ timeline: next.value });
    }
  }
  async function save(render: boolean) {
    if (saving || job) return;
    setSaving(true);
    setError("");
    try {
      const node = crypto.randomUUID();
      const resolved = resolveCutExportTimeline(timeline, () => undefined);
      if (!resolved) throw new Error("时间线中有不可用素材");
      const snapshot = await createCanvas({
        title: `剪辑 · ${draft.title.trim() || "未命名剪辑"}`,
        graph: editingGraph(node, timeline, media),
      });
      patch({ canvas: snapshot.id });
      if (render) {
        const id = await exportCanvasCut(snapshot.id, node, resolved);
        setResult(undefined);
        setPaused(false);
        patch({ job: id, output: undefined });
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存失败，请重试");
    } finally {
      setSaving(false);
    }
  }
  return (
    <main className="flex min-w-0 flex-col gap-3 px-3 pb-4 pt-3 md:px-5">
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="flex items-center gap-2 text-lg font-semibold">
          <Scissors className="size-5" />
          剪辑工作室
        </h1>
        <input
          aria-label="剪辑名称"
          className="mr-auto min-w-0 max-w-full rounded-lg bg-transparent px-3 py-2 text-sm hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-ring"
          value={draft.title}
          onChange={(event) => patch({ title: event.target.value })}
        />
        <Button variant="outline" onClick={() => setPicker(true)}>
          <FolderOpen />
          导入素材
        </Button>
        <Button
          variant="outline"
          disabled={saving || !!job || (!media.length && !timelineEnd(timeline))}
          onClick={() => void save(false)}
        >
          <Save />
          保存画布副本
        </Button>
        <Button
          disabled={saving || !!job || !timelineEnd(timeline)}
          title="保存到新画布并导出"
          onClick={() => void save(true)}
        >
          {job || saving ? <Loader2 className="animate-spin" /> : <Film />}
          {job ? "合成中" : "导出成片"}
        </Button>
      </header>
      {(canvas || result || paused) && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {canvas && (
            <Link className="underline underline-offset-4" to={`/canvas/${canvas}`}>
              打开画布副本
            </Link>
          )}
          {paused && (
            <>
              <span role="alert">暂时无法读取成片</span>
              <Button
                variant="outline"
                onClick={() => {
                  setPaused(false);
                  setRetry((value) => value + 1);
                }}
              >
                重新查询
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setPaused(false);
                  patch({ job: undefined, output: undefined });
                }}
              >
                停止跟踪
              </Button>
            </>
          )}
          {result && (
            <>
              <a
                href={result.url}
                download={result.fileName || "成片.mp4"}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1"
              >
                <Download className="size-4" />
                下载上次成片
              </a>
              <SaveAsset key={result.id} assetId={result.id} />
            </>
          )}
        </div>
      )}
      {(storageFailed || error) && (
        <p role="alert" className="text-sm text-destructive">
          {storageFailed ? "浏览器无法保存草稿，请保存画布副本。" : ""}
          {error}
        </p>
      )}
      <div className="min-w-0 overflow-x-auto rounded-[28px] bg-chrome ring-1 ring-chrome-border">
        <div className="relative h-[max(640px,calc(100svh-11rem))] min-w-[860px]">
          <TimelineEditor
            layoutId="editing-studio"
            ratio="16:9"
            readOnly={picker}
            host={host}
            timeline={timeline}
            onChange={(next) => {
              setHistory((previous) => pushHistory(previous, timeline));
              patch({ timeline: next });
            }}
            history={{
              canUndo: !!history.past.length,
              canRedo: !!history.future.length,
              undo: () => move(false),
              redo: () => move(true),
            }}
          />
        </div>
      </div>
      <AssetPickerDialog
        open={picker}
        onOpenChange={setPicker}
        title="导入项目素材"
        confirmLabel="导入"
        onConfirm={(assets) => {
          setError("");
          patch({
            media: mergeMedia(
              media,
              assets.map((asset) => ({
                assetId: asset.id,
                kind: asset.kind,
                url: asset.url,
                label: asset.fileName || `素材 ${asset.id}`,
              })),
            ),
          });
        }}
      />
    </main>
  );
}
