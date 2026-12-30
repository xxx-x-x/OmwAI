import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { createPortal } from "react-dom";
import {
  AudioLines,
  ArrowLeft,
  ChevronRight,
  Download,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import { createCanvas } from "@/api/canvas";
import { getGenerationTasksByIds } from "@/api/generation-task";
import { ComposerSubmit } from "@/components/home/composer-submit";
import { ModelMenu } from "@/components/home/composer-model";
import { ParamsPopover } from "@/components/home/composer-params";
import {
  composerFrame,
  composerRing,
  composerText,
  composerBar,
} from "@/components/home/composer-layout";
import { SoundShelf } from "./shelf";
import { SoundLibrary } from "./library";
import { ThemeToggle } from "@/components/theme-toggle";
import { projects } from "./project";
import { Button } from "@/components/ui/button";
import { useRemoteModels } from "@/hooks/use-models";
import { useCreditsStore } from "@/store/credits";
import { useMeStore } from "@/store/me";
import { useTask } from "@/store/tasks";
import { evaluateSend, type ComposerRef } from "@/utils/conversation/submission";
import { acceptTasks, cancelTasks, submitCanvasTasks } from "@/utils/tasks/gateway";
import { isActiveStatus, isCancelableTask } from "@/utils/tasks/status";
import { acceptableRefKinds } from "@/utils/tasks/capabilities";
import { paramsForRefs, runGeneration } from "@/pages/game/generation";
import { References, SaveAsset } from "@/pages/game/library";
import { Effects } from "@/pages/game/workbench";
import { Trimmer } from "./trimmer";

const Multitrack = lazy(() => import("./multitrack"));
const previewCount = 4;
type Take = { id: string; canvas: string; title: string };
function readTakes(key: string): Take[] {
  try {
    const items = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(items)
      ? items
          .filter(
            (item) =>
              typeof item?.id === "string" &&
              typeof item.canvas === "string" &&
              typeof item.title === "string",
          )
          .slice(0, 30)
      : [];
  } catch {
    return [];
  }
}
function Recording({
  take,
  onEdit,
}: {
  take: Take;
  onEdit: (name: string, url: string, multi?: boolean) => void;
}) {
  const task = useTask(take.id);
  const active = task && isActiveStatus(task.status);
  return (
    <article className="min-w-0 space-y-3 rounded-2xl bg-chrome p-4 ring-1 ring-chrome-border">
      <div className="flex items-center gap-2">
        <AudioLines className="size-4 shrink-0 text-beam" />
        <h3 className="min-w-0 flex-1 truncate text-sm font-medium" title={take.title}>
          {take.title}
        </h3>
        <Link
          to={`/canvas/${take.canvas}`}
          className="shrink-0 text-xs text-muted-foreground hover:text-foreground"
        >
          打开画布
        </Link>
      </div>
      {active && (
        <div className="flex items-center gap-2 text-sm">
          <Loader2 className="size-4 animate-spin" />
          生成中
          {isCancelableTask(task) && (
            <Button className="ml-auto" variant="ghost" onClick={() => void cancelTasks([take.id])}>
              取消生成
            </Button>
          )}
        </div>
      )}
      {!active && !task?.outputs?.length && (
        <p className="text-sm text-muted-foreground">
          {task?.error_message ||
            (task?.status === "canceled" ? "已取消" : task ? "暂无可用音频" : "等待任务信息")}
        </p>
      )}
      {task?.outputs?.map(
        (asset, index) =>
          asset.url && (
            <div key={asset.asset_id ?? index} className="flex flex-wrap items-center gap-2">
              <audio controls preload="none" className="w-full min-w-0" src={asset.url} />
              <Button
                size="sm"
                variant="outline"
                onClick={(event) => {
                  event.currentTarget
                    .closest("article")
                    ?.querySelectorAll("audio")
                    .forEach((audio) => audio.pause());
                  if (asset.url) onEdit(take.title, asset.url);
                }}
              >
                <SlidersHorizontal />
                声音设计
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  if (asset.url) onEdit(take.title, asset.url, true);
                }}
              >
                加入多轨
              </Button>
              <a
                href={asset.url}
                download
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm hover:bg-chrome-hover"
              >
                <Download className="size-4" />
                下载
              </a>
              {asset.asset_id && <SaveAsset assetId={String(asset.asset_id)} />}
            </div>
          ),
      )}
    </article>
  );
}
export default function Sound() {
  const owner = useMeStore((state) => state.me?.id);
  return owner ? <Studio key={owner} storage={`omwai:sound:1:${owner}`} /> : null;
}
function Studio({ storage }: { storage: string }) {
  const [recent, setRecent] = useState<{ id: string; name: string; updated: number }[]>([]);
  const [search, setSearch] = useSearchParams();
  const editor = useRef<{ load: (name: string, url: string) => Promise<void> }>(null);
  const [incoming, setIncoming] = useState<{ name: string; source: string }>();
  function edit(name: string, url: string, multi = false) {
    if (multi) {
      setIncoming({ name, source: url });
      setSearch({ tool: "multitrack" });
      return;
    }
    setSearch({ tool: "trim" });
    void editor.current?.load(name, url);
  }
  const tool = search.get("tool");
  const local = tool === "local" || tool === "trim" || tool === "multitrack";
  const history = tool === "history";
  useEffect(() => {
    if (local || history) return;
    let disposed = false;
    void projects(storage)
      .then(async (library) => {
        try {
          const items = await library.list();
          if (!disposed) setRecent(items.slice(0, 4));
        } finally {
          library.close();
        }
      })
      .catch(() => {});
    return () => {
      disposed = true;
    };
  }, [local, history, storage]);
  const [takes, setTakes] = useState(() => readTakes(storage));
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [refs, setRefs] = useState<ComposerRef[]>([]);
  const [key, setKey] = useState("");
  const [params, setParams] = useState<Record<string, Record<string, unknown>>>({});
  const input = useRef<HTMLTextAreaElement>(null);
  const remote = useRemoteModels("audio", !local && !history);
  const model = remote.models.find((item) => item.key === key) ?? remote.models[0];
  const values = model ? (params[model.key] ?? {}) : {};
  const hasSlot = refs.length > 0 || acceptableRefKinds(model?.capabilities).length > 0;
  const available = useCreditsStore((state) => state.credits?.available ?? null);
  const send = evaluateSend({ model, refs, text, available, sending, params: values });
  useEffect(() => {
    const ids = readTakes(storage).map((item) => item.id);
    if (!ids.length) return;
    const controller = new AbortController();
    void getGenerationTasksByIds(ids, controller.signal)
      .then((views) => {
        if (!controller.signal.aborted) acceptTasks(views);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("历史任务读取失败，可从画布查看");
      });
    return () => controller.abort();
  }, [storage]);
  async function generate() {
    if (!model || !send.canSend || !text.trim() || sending) return;
    setSending(true);
    setError("");
    const title = text.trim().slice(0, 36);
    try {
      const result = await runGeneration(
        {
          studio: "音效",
          title,
          tool: { kind: "audio", title: "音效", name: "音效生成", delivery: "" },
          model,
          send,
          refs,
        },
        createCanvas,
        submitCanvasTasks,
      );
      const next = [
        ...result.ids.map((id) => ({ id, canvas: result.canvas, title })),
        ...takes,
      ].slice(0, 30);
      setTakes(next);
      setError(result.errors.join("；"));
      try {
        localStorage.setItem(storage, JSON.stringify(next));
      } catch {
        setError("浏览器无法保存历史，任务仍可在画布查看");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "提交失败，请重试");
    } finally {
      setSending(false);
    }
  }
  const fullscreen = tool === "multitrack";
  useEffect(() => {
    if (!fullscreen) return;
    const root = document.getElementById("root");
    if (!root) return;
    const previous = root.inert;
    root.inert = true;
    return () => {
      root.inert = previous;
    };
  }, [fullscreen]);
  const page = (
    <main
      className={
        fullscreen
          ? "fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-background text-foreground"
          : "mx-auto w-full min-w-0 max-w-320 px-4 pb-24 md:px-10"
      }
    >
      {(local || history) && (
        <header
          className={
            fullscreen
              ? "flex h-12 items-center gap-3 border-b border-chrome-border bg-chrome px-3"
              : "flex items-center gap-3 py-6"
          }
        >
          <Link
            to="/sound"
            aria-label="返回音效工作室"
            title="返回音效工作室"
            className="grid size-9 place-items-center rounded-full bg-chrome ring-1 ring-chrome-border hover:bg-chrome-hover"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <h1 className={fullscreen ? "text-sm font-semibold" : "text-xl font-semibold"}>
            {history
              ? "全部音效记录"
              : tool === "local"
                ? "本地合成"
                : tool === "multitrack"
                  ? "多轨工作台"
                  : "声音设计"}
          </h1>
          {fullscreen && (
            <div className="ml-auto">
              <ThemeToggle />
            </div>
          )}
        </header>
      )}
      <section
        hidden={!local}
        className={
          tool === "local"
            ? "mx-auto max-w-2xl rounded-[28px] bg-chrome p-5 ring-1 ring-chrome-border backdrop-blur-xl sm:p-8"
            : tool === "multitrack"
              ? "min-w-0"
              : "mx-auto max-w-5xl"
        }
      >
        <div hidden={tool !== "trim"}>
          <Trimmer ref={editor} active={tool === "trim"} />
        </div>
        {tool === "local" && <Effects />}
        {tool === "multitrack" && (
          <Suspense fallback={<p role="status">正在加载多轨引擎…</p>}>
            <Multitrack
              owner={storage}
              projectId={search.get("project") ?? undefined}
              onOpened={() => setSearch({ tool: "multitrack" }, { replace: true })}
              incoming={incoming}
              consumed={() => setIncoming(undefined)}
            />
          </Suspense>
        )}
      </section>
      {!local && !history && (
        <>
          <section className="pt-4 md:pt-6">
            <div className="mx-auto flex max-w-270 flex-wrap items-center justify-between gap-3">
              <h1 className="flex items-center gap-3 font-display text-2xl font-semibold">
                <AudioLines className="size-7 text-beam" />
                音效工作室
              </h1>
              <Button onClick={() => setSearch({ tool: "multitrack", project: "new" })}>
                新建多轨工程
              </Button>
            </div>
            {recent.length > 0 && (
              <section className="mx-auto mt-6 max-w-270">
                <h2 className="mb-3 text-sm font-semibold">最近工程</h2>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  {recent.map((item) => (
                    <Link
                      key={item.id}
                      className="flex min-w-0 items-center gap-3 rounded-lg border border-chrome-border bg-chrome p-3 hover:bg-chrome-hover"
                      to={`/sound?tool=multitrack&project=${encodeURIComponent(item.id)}`}
                    >
                      <AudioLines className="size-5 shrink-0 text-beam" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{item.name}</span>
                        <time className="text-xs text-muted-foreground">
                          {new Date(item.updated).toLocaleString()}
                        </time>
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            )}
            {((remote.status === "ready" && !model) || remote.status === "error") && (
              <div
                role="status"
                className="mx-auto mt-5 flex max-w-270 items-center justify-between gap-3 border-y border-chrome-border py-3 text-sm text-muted-foreground"
              >
                <span>
                  {remote.status === "error"
                    ? "音频模型加载失败"
                    : "当前账号暂无可用的音频生成模型"}
                </span>
                <Button variant="ghost" size="sm" onClick={() => void remote.reload()}>
                  <RefreshCw />
                  重新加载
                </Button>
              </div>
            )}
            <div hidden={!model && (remote.status === "ready" || remote.status === "error")}>
              <div className="mx-auto mt-6 w-full max-w-270 md:mt-7">
                <div className={composerFrame} data-slot="sound-composer">
                  <div aria-hidden className={composerRing} />
                  <References
                    tile
                    model={model}
                    refs={refs}
                    disabled={sending}
                    onChange={(items) => {
                      if (model && items.length > refs.length)
                        setParams({ ...params, [model.key]: paramsForRefs(model, values, items) });
                      setRefs(items);
                    }}
                  />
                  <textarea
                    ref={input}
                    rows={3}
                    aria-label="声音描述"
                    readOnly={sending}
                    className={`${composerText} min-h-21 min-w-0 placeholder:text-muted-foreground ${hasSlot ? "" : "col-span-full"}`}
                    placeholder="描述声音、场景和距离，例如：雨滴敲在窗上，远处传来车声…"
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    onKeyDown={(event) => {
                      if (
                        event.key === "Enter" &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault();
                        if (!event.repeat) void generate();
                      }
                    }}
                  />
                  <div className={composerBar}>
                    <ModelMenu
                      models={remote.models}
                      status={remote.status}
                      value={model}
                      onChange={setKey}
                    />
                    {model ? (
                      <ParamsPopover
                        model={model}
                        params={values}
                        refs={refs}
                        onChange={(name, value) =>
                          setParams({ ...params, [model.key]: { ...values, [name]: value } })
                        }
                      />
                    ) : (
                      <Button
                        variant="ghost"
                        aria-label="刷新模型"
                        title="刷新模型"
                        disabled={remote.status === "loading"}
                        onClick={() => void remote.reload()}
                      >
                        <RefreshCw />
                      </Button>
                    )}
                    <ComposerSubmit
                      label="生成音效"
                      hint={send.hint || "生成音效（Enter，Shift+Enter 换行）"}
                      credits={model ? send.creditsTotal : null}
                      costTitle={`预估积分${available === null ? "" : `；可用 ${available}`}`}
                      insufficient={available !== null && send.creditsTotal > available}
                      disabled={sending || !text.trim() || !send.canSend}
                      sending={sending}
                      onClick={() => void generate()}
                    />
                  </div>
                  {(error || send.hint) && (
                    <p
                      role="status"
                      className="col-span-full -mt-1 min-h-4 px-1 text-xs text-destructive"
                    >
                      {error || send.hint}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </section>
          <SoundShelf
            showExamples={!!model}
            disabled={sending}
            onPick={(example) => {
              setText(text.trim() ? `${text}\n${example}` : example);
              input.current?.focus();
            }}
          />
          <SoundLibrary storage={storage} edit={edit} />
        </>
      )}
      {!local && (history || takes.length > 0) && (
        <section className={history ? "" : "mt-12 md:mt-14"}>
          <div className="mb-5 flex items-center gap-2">
            <h2 className="text-[17px] font-semibold">{history ? "本机记录" : "最近生成"}</h2>
            {!!takes.length && (
              <span className="text-sm tabular-nums text-muted-foreground">{takes.length}</span>
            )}
            {!history && takes.length > previewCount && (
              <Link
                className="ml-auto inline-flex h-8 items-center rounded-full px-3 text-[13px] text-muted-foreground hover:bg-chrome-hover"
                to="/sound?tool=history"
              >
                更多
                <ChevronRight className="size-4" />
              </Link>
            )}
          </div>
          {takes.length ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {(history ? takes : takes.slice(0, previewCount)).map((take) => (
                <Recording key={take.id} take={take} onEdit={edit} />
              ))}
            </div>
          ) : (
            <div className="grid place-content-center justify-items-center gap-2 py-10 text-sm text-muted-foreground">
              <AudioLines className="size-10 opacity-50" />
              暂无生成记录
              <Link className="text-foreground underline underline-offset-4" to="/assets">
                浏览资产库
              </Link>
            </div>
          )}
        </section>
      )}
    </main>
  );
  return fullscreen ? createPortal(page, document.body) : page;
}
