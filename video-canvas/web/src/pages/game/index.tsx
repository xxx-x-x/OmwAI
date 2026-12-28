import { Workbench, type Assets } from "./workbench";
import { GameSelect } from "./game-select";
import { ToolStage } from "./tool-stage";
import { Markdown } from "@/pages/canvas/agent/markdown";
import { cn } from "@/lib/utils";
import { useEffect, useState, useLayoutEffect, useRef } from "react";
import { Link, useSearchParams, useNavigate } from "react-router";
import { parseRules } from "./export";
import { level } from "./editor-model";
import { Gallery, Related } from "./gallery";
import { quickTool, resolveEntry } from "./directory";
import { openDB } from "idb";
import { ArrowLeft, FolderOpen, Gamepad2, Save, Download, Undo2 } from "lucide-react";
import { ComposerSubmit } from "@/components/home/composer-submit";
import { Button } from "@/components/ui/button";
import { VendorAvatar } from "@/components/admin-ui/vendor-avatar";
import { priceLabel } from "@/utils/pricing/quote";
import { DialogSession } from "@/components/dialog-session";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { createCanvas } from "@/api/canvas";
import { REMOTE_KIND_OF_NODE } from "@/constants/canvas";
import { useRemoteModels } from "@/hooks/use-models";
import { useMeStore } from "@/store/me";
import { useCreditsStore } from "@/store/credits";
import { useTask, useTasksStore, findTask } from "@/store/tasks";
import { evaluateSend, type ComposerRef } from "@/utils/conversation/submission";
import { submitCanvasTasks, cancelTasks, acceptTasks } from "@/utils/tasks/gateway";
import { getGenerationTasksByIds } from "@/api/generation-task";
import { ParamsPopover } from "@/components/home/composer-params";
import { References, SaveAsset } from "./library";
import { paramsForRefs, runGeneration } from "./generation";
import { isActiveStatus, isCancelableTask, outputText } from "@/utils/tasks/status";
import { requestFor, tools } from "./catalog";

const field =
  "min-w-0 max-w-full rounded-lg border border-chrome-border bg-chrome px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring";
type Draft = Assets & {
  tasks?: string[];
  settings?: Record<
    string,
    { modelKey?: string; refs?: ComposerRef[]; params?: Record<string, Record<string, unknown>> }
  >;
  briefs?: Record<string, string>;
  taskTool?: string;
  title: string;
  spec: string;
  brief: string;
  name: string;
  result: string;
  canvas?: string;
  task?: string;
};
const blank: Draft = { title: "", spec: "", brief: "", name: tools[0].name, result: "" };
type Project = { id: string; revision: number; versions: Draft[] };
const database = () =>
  openDB("omwai-game", 1, {
    upgrade(db) {
      db.createObjectStore("projects");
    },
  });

export default function GamePage() {
  const owner = useMeStore((state) => state.me?.id);
  return <Studio key={owner} owner={owner} />;
}

function Studio({ owner }: { owner?: string }) {
  const [draft, setDraft] = useState(blank);
  const [projects, setProjects] = useState<Project[]>([]);
  const [current, setCurrent] = useState<Project>();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("全部");
  const [params] = useSearchParams();
  const entry = resolveEntry(params.get("tool"));
  const navigate = useNavigate();
  const galleryTop = useRef(0);
  const previous = useRef(entry);
  useLayoutEffect(() => {
    if (previous.current === entry) return;
    previous.current = entry;
    window.scrollTo({ top: entry ? 0 : galleryTop.current, behavior: "instant" });
  }, [entry]);
  const mode = entry?.mode ?? "AI 工具";
  const [manage, setManage] = useState(false);
  const [confirmation, setConfirmation] = useState<{ title: string; apply: () => void }>();
  function confirmChange(required: boolean, title: string, apply: () => void) {
    if (required) setConfirmation({ title, apply });
    else apply();
  }
  const [editorSession, resetEditor] = useState(0);
  const [error, setError] = useState("");
  const [projectError, setProjectError] = useState("");
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const submitting = useRef(false);
  const patch = (values: Partial<Draft>) => setDraft((previous) => ({ ...previous, ...values }));
  const tool = entry?.tool ?? quickTool;
  const brief = draft.briefs?.[tool.name] ?? (draft.name === tool.name ? draft.brief : "");
  const taskTool = draft.taskTool ?? draft.name;
  const here = taskTool === tool.name;
  const kind = REMOTE_KIND_OF_NODE[tool.kind];
  const remote = useRemoteModels(kind, mode === "AI 工具");
  const settings = draft.settings?.[tool.name] ?? {};
  const updateSettings = (change: typeof settings) =>
    patch({ settings: { ...draft.settings, [tool.name]: { ...settings, ...change } } });
  const model = remote.models.find((item) => item.key === settings.modelKey) ?? remote.models[0];
  const refs = settings.refs ?? [];
  const modelParams = model ? (settings.params?.[model.key] ?? {}) : {};
  const available = useCreditsStore((state) => state.credits?.available ?? null);
  const task = useTask(draft.task);
  const taskIds = draft.tasks ?? (draft.task ? [draft.task] : []);
  const active = useTasksStore((state) =>
    taskIds.some((id) => {
      const snapshot = findTask(state.tasks, id);
      return !!snapshot && isActiveStatus(snapshot.status);
    }),
  );
  useEffect(() => {
    const ids = draft.tasks ?? (draft.task ? [draft.task] : []);
    const missing = ids.filter((id) => !findTask(useTasksStore.getState().tasks, id));
    if (!missing.length) return;
    const controller = new AbortController();
    void getGenerationTasksByIds(missing, controller.signal)
      .then((views) => {
        if (!controller.signal.aborted) acceptTasks(views);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("任务恢复失败，请打开生成画布查看");
      });
    return () => controller.abort();
  }, [draft.tasks, draft.task]);
  const prompt = requestFor(tool, brief, draft.spec);
  const send = evaluateSend({ model, text: prompt, params: modelParams, refs, available, sending });
  const dirty = draft !== (current?.versions.at(-1) ?? blank);
  const busy = sending || saving || active;
  useEffect(() => {
    if (!owner) return;
    void database()
      .then(async (db) => {
        try {
          setProjects(await db.getAll("projects", IDBKeyRange.bound([owner, ""], [owner, []])));
        } finally {
          db.close();
        }
      })
      .catch(() => setProjectError("无法读取本机项目，请检查浏览器存储权限"));
  }, [owner]);
  function selectProject(id: string) {
    confirmChange(dirty, "放弃未保存的修改？", () => {
      const selected = projects.find((item) => item.id === id);
      setCurrent(selected);
      setDraft(selected?.versions.at(-1) ?? blank);
      setProjectError("");
      resetEditor((value) => value + 1);
      setError("");
      setQuery("");
    });
  }
  async function save(copy: boolean) {
    if (!owner || saving) return;
    setSaving(true);
    setProjectError("");
    try {
      const previous = copy ? undefined : current;
      const id = previous?.id ?? crypto.randomUUID();
      const db = await database();
      try {
        const transaction = db.transaction("projects", "readwrite");
        const stored: Project | undefined = await transaction.store.get([owner, id]);
        if (stored?.revision !== previous?.revision)
          throw new Error("本机项目已有更新，请另存为新项目");
        const next = {
          id,
          revision: (previous?.revision ?? 0) + 1,
          versions: [...(previous?.versions ?? []), draft],
        };
        await transaction.store.put(next, [owner, id]);
        await transaction.done;
        setCurrent(next);
        setProjects((list) => [next, ...list.filter((item) => item.id !== id)]);
      } finally {
        db.close();
      }
    } catch (caught) {
      setProjectError(caught instanceof Error ? caught.message : "保存失败，草稿仍保留");
    } finally {
      setSaving(false);
    }
  }
  async function generate() {
    if (!send.canSend || busy || !model || !brief.trim() || submitting.current) return;
    submitting.current = true;
    setSending(true);
    setError("");
    try {
      const result = await runGeneration(
        { tool, title: draft.title, model, send, refs },
        createCanvas,
        submitCanvasTasks,
      );
      patch({ canvas: result.canvas, task: result.ids[0], tasks: result.ids, taskTool: tool.name });
      if (result.errors.length) setError(result.errors.join("；"));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "生成失败，请重试");
    } finally {
      submitting.current = false;
      setSending(false);
    }
  }
  const text = here && task && outputText(task);
  function openResult(value: string) {
    try {
      if (tool.title === "地图与关卡") {
        const map = level(
          JSON.parse(
            value
              .trim()
              .replace(/^```(?:json)?\s*/i, "")
              .replace(/```$/, ""),
          ).tiles,
        );
        confirmChange(!!draft.tiles, "用新关卡替换当前地图？", () => {
          patch({ tiles: map.tiles });
          navigate("/game?tool=地图关卡");
        });
      } else {
        const rules = parseRules(value);
        confirmChange(!!draft.rules, "用新玩法替换当前参数？", () => {
          patch({ rules });
          navigate("/game?tool=试玩与导出");
        });
      }
      setError("");
    } catch (caught) {
      setError(
        caught instanceof SyntaxError
          ? "生成内容不是有效 JSON，请采用候选后编辑文稿"
          : caught instanceof Error
            ? caught.message
            : "无法导入生成结果",
      );
    }
  }
  const media = task?.outputs?.[0];
  const inputRef = useRef<HTMLTextAreaElement>(null);
  function changeBrief(value: string) {
    patch({
      name: tool.name,
      taskTool,
      brief: value,
      briefs: { [draft.name]: draft.brief, ...draft.briefs, [tool.name]: value },
    });
  }
  const manuscript = (
    <>
      <textarea
        className="min-h-56 w-full flex-1 resize-y bg-transparent text-[15px] leading-7 outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg p-2"
        aria-label="项目文稿"
        value={draft.result}
        placeholder="项目文稿…"
        onChange={(event) => patch({ result: event.target.value })}
      />
      <div className="flex flex-wrap items-center gap-2 border-t border-chrome-border pt-3">
        <span className="mr-auto text-xs text-muted-foreground tabular-nums">
          {draft.result.length} 字符
        </span>
        <Button
          variant="outline"
          disabled={!draft.result}
          onClick={() => {
            const link = document.createElement("a");
            link.download = `${draft.title || tool.name}.md`;
            link.href = `data:text/markdown;charset=utf-8,${encodeURIComponent(draft.result)}`;
            link.click();
          }}
        >
          <Download />
          导出文稿
        </Button>
        <Button
          variant="ghost"
          disabled={!dirty || busy}
          onClick={() => selectProject(current?.id ?? "")}
        >
          <Undo2 />
          还原项目
        </Button>
      </div>
    </>
  );
  const candidate = (
    <>
      {text && (
        <>
          <div className="min-w-0 break-words text-[15px] leading-7">
            <Markdown text={text} breaks />
          </div>
          <div className="mt-auto flex flex-wrap gap-2 border-t border-chrome-border pt-4">
            <Button
              variant="outline"
              onClick={() =>
                confirmChange(!!draft.result, "用候选替换当前文稿？", () => patch({ result: text }))
              }
            >
              {draft.result === text ? "已采用" : "采用候选"}
            </Button>
            {tool.title === "组装与试玩" && (
              <Button onClick={() => openResult(text)}>应用并进入试玩</Button>
            )}
            {tool.title === "地图与关卡" && (
              <Button onClick={() => openResult(text)}>导入地图关卡</Button>
            )}
          </div>
        </>
      )}
      {here && media?.url && (
        <>
          <div className="grid min-h-48 flex-1 place-items-center overflow-hidden rounded-[22px] bg-background/40 ring-1 ring-chrome-border">
            {media.media_type === "image" ? (
              <img
                className="max-h-[55svh] max-w-full object-contain"
                src={media.url}
                alt="生成候选"
              />
            ) : media.media_type === "video" ? (
              <video className="max-h-[55svh] max-w-full" controls src={media.url} />
            ) : (
              <audio className="w-full max-w-sm" controls src={media.url} />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {media.asset_id && <SaveAsset assetId={String(media.asset_id)} />}
            {media.media_type === "image" && (
              <Link className="text-sm underline" to="/game?tool=真像素转换">
                进入真像素转换
              </Link>
            )}
          </div>
        </>
      )}
    </>
  );
  return (
    <main
      onClickCapture={() => {
        if (!entry) galleryTop.current = window.scrollY;
      }}
      className={cn(
        "mx-auto w-full min-w-0 px-4 md:px-8",
        entry ? "max-w-[96rem] space-y-4 py-4" : "max-w-6xl space-y-6 py-8",
      )}
    >
      <header className="flex flex-wrap items-center gap-3">
        {entry ? (
          <Link
            to="/game"
            aria-label="返回游戏工作室"
            title="返回游戏工作室"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-chrome text-muted-foreground ring-1 ring-chrome-border hover:bg-chrome-hover hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
          </Link>
        ) : (
          <Gamepad2 className="size-7" />
        )}
        <div className="mr-auto min-w-0 flex-1">
          {entry && (
            <div className="truncate text-xs text-muted-foreground">游戏工作室 / {entry.title}</div>
          )}
          <h1 className={cn("font-semibold", entry ? "text-lg" : "text-2xl")}>
            {entry?.name ?? "游戏工作室"}
          </h1>
        </div>
        <Dialog open={manage} onOpenChange={setManage}>
          <DialogTrigger
            render={
              <Button
                variant="outline"
                className="max-w-full rounded-full bg-chrome border-chrome-border"
              />
            }
          >
            <FolderOpen />
            我的项目
            {current && (
              <span className="max-w-32 truncate text-muted-foreground">
                {current.versions.at(-1)?.title}
              </span>
            )}
            {dirty && <span className="text-xs text-muted-foreground">未保存</span>}
          </DialogTrigger>
          <DialogContent className="flex max-h-[min(90dvh,44rem)] flex-col gap-0 overflow-hidden rounded-2xl bg-chrome p-0 shadow-lg ring-chrome-border backdrop-blur-xl backdrop-saturate-150 [corner-shape:squircle] sm:max-w-lg">
            <DialogSession open={manage}>
              <div className="shrink-0 px-5 pt-5 pb-4 pr-12">
                <DialogTitle className="flex items-center gap-2">
                  <FolderOpen className="size-5" />
                  我的项目
                </DialogTitle>
                <DialogDescription className="mt-1 text-xs tabular-nums">
                  {!owner ? "登录后可保存本机项目" : `本机项目 · ${projects.length} 个`}
                  {current ? ` · v${current.revision}` : ""}
                </DialogDescription>
              </div>
              <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain border-y border-chrome-border px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <GameSelect
                    label="本机项目"
                    className="grow basis-44"
                    disabled={busy || !projects.length}
                    value={current?.id ?? ""}
                    onChange={selectProject}
                    options={[
                      { value: "", label: "新项目" },
                      ...projects.map((project) => ({
                        value: project.id,
                        label: project.versions.at(-1)?.title || "未命名项目",
                        detail: `本机 · v${project.revision}`,
                      })),
                    ]}
                  />
                  {current && (
                    <GameSelect
                      disabled={busy}
                      label="恢复版本"
                      value=""
                      options={current.versions
                        .map((version, index) => ({
                          value: String(index),
                          label: `v${index + 1} · ${version.name}`,
                          detail: version.title,
                        }))
                        .reverse()}
                      onChange={(value) => {
                        confirmChange(true, `用 v${Number(value) + 1} 替换当前草稿？`, () => {
                          setDraft(current.versions[Number(value)]);
                          setProjectError("");
                          resetEditor((value) => value + 1);
                          setError("");
                        });
                      }}
                    />
                  )}
                </div>
                <label className="grid gap-2 text-sm font-medium">
                  项目名
                  <input
                    required
                    disabled={saving}
                    className={`${field} h-10 w-full font-normal`}
                    placeholder="输入项目名"
                    value={draft.title}
                    onChange={(event) => patch({ title: event.target.value })}
                  />
                </label>
                <label className="grid gap-2 text-sm font-medium">
                  项目规范
                  <textarea
                    disabled={saving}
                    className={`${field} min-h-24 w-full resize-y py-2 font-normal`}
                    placeholder="世界观、色板、尺寸、引擎版本…"
                    value={draft.spec}
                    onChange={(event) => patch({ spec: event.target.value })}
                  />
                </label>
                {projectError && (
                  <p role="alert" className="break-words text-sm text-destructive">
                    {projectError}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 p-4">
                <span role="status" className="mr-auto text-xs text-muted-foreground">
                  {saving ? "保存中…" : dirty ? "未保存" : current ? "已保存到本机" : ""}
                </span>
                {current && (
                  <Button
                    variant="outline"
                    disabled={busy || !draft.title.trim()}
                    onClick={() => void save(true)}
                  >
                    另存为
                  </Button>
                )}
                <Button
                  disabled={!owner || !draft.title.trim() || busy || !dirty}
                  onClick={() => void save(false)}
                >
                  <Save />
                  保存到本机
                </Button>
              </div>
            </DialogSession>
          </DialogContent>
        </Dialog>
      </header>
      <AlertDialog
        open={!!confirmation}
        onOpenChange={(open) => {
          if (!open) setConfirmation(undefined);
        }}
      >
        <AlertDialogContent>
          <DialogSession open={!!confirmation}>
            <AlertDialogTitle>{confirmation?.title}</AlertDialogTitle>
            <AlertDialogDescription>
              当前内容将被替换，已保存的项目版本不受影响。
            </AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  confirmation?.apply();
                  setConfirmation(undefined);
                }}
              >
                确认替换
              </AlertDialogAction>
            </AlertDialogFooter>
          </DialogSession>
        </AlertDialogContent>
      </AlertDialog>
      {error && !manage && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {!here && draft.task && (
        <Link
          className="block text-sm text-muted-foreground underline"
          to={resolveEntry(`ai:${taskTool}`)?.href ?? "/game"}
        >
          {active ? "生成中" : "最近生成"} · {taskTool}
        </Link>
      )}
      {mode !== "AI 工具" ? (
        <div className="min-w-0 rounded-[28px] bg-chrome p-4 ring-1 ring-chrome-border backdrop-blur-xl sm:p-6">
          <Workbench
            key={editorSession}
            draft={draft}
            bind={patch}
            mode={mode}
            url={media?.media_type === "image" ? media.url : undefined}
          />
        </div>
      ) : (
        <section
          className={
            entry
              ? "grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(21rem,0.85fr)_minmax(0,1.45fr)]"
              : "mx-auto min-w-0 max-w-3xl py-3"
          }
        >
          <div
            className={cn(
              "min-w-0 space-y-4",
              entry &&
                "rounded-[28px] bg-chrome p-4 ring-1 ring-chrome-border backdrop-blur-xl sm:p-5",
            )}
          >
            {entry ? (
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">创作需求</h2>
                <span className="rounded-full bg-chrome-hover px-3 py-1 text-xs text-muted-foreground">
                  {{ script: "文本", image: "图片", video: "视频", audio: "音频" }[tool.kind]}
                </span>
              </div>
            ) : (
              <h2 className="text-center text-2xl font-semibold md:text-3xl">
                今天想做什么<span className="text-beam">游戏</span>？
              </h2>
            )}
            <div className="group/composer relative space-y-2.5 rounded-3xl border border-border bg-card p-3 pt-4 pl-4 shadow-[0_1px_2px_oklch(0_0_0/0.04),0_18px_40px_-28px_oklch(0_0_0/0.35)] focus-within:border-foreground/40">
              <div
                aria-hidden="true"
                className="home-ring pointer-events-none group-focus-within/composer:opacity-0"
              />
              <textarea
                ref={inputRef}
                className={cn(
                  "block w-full resize-y bg-transparent text-[15px] leading-[1.65] outline-none",
                  entry ? "min-h-40" : "min-h-21",
                )}
                aria-label="创作内容"
                placeholder={
                  entry
                    ? `描述你想创作的${tool.name}…`
                    : "例如：做一款 60 秒的太空收集游戏，目标是找到 12 颗能量晶体…"
                }
                value={brief}
                disabled={sending}
                onChange={(event) => changeBrief(event.target.value)}
              />
              <References
                key={tool.name}
                model={model}
                refs={refs}
                onChange={(items) =>
                  updateSettings({
                    refs: items,
                    params:
                      model && items.length > refs.length
                        ? {
                            ...settings.params,
                            [model.key]: paramsForRefs(model, modelParams, items),
                          }
                        : settings.params,
                  })
                }
                disabled={busy}
              />
              <div className="flex flex-wrap items-center gap-x-0.5 gap-y-1">
                <GameSelect
                  label="生成模型"
                  className="max-w-[min(100%,14rem)] border-transparent bg-transparent text-[13px] hover:bg-muted"
                  value={model?.key ?? ""}
                  disabled={busy}
                  placeholder={
                    remote.status === "error"
                      ? "模型加载失败"
                      : remote.status === "ready"
                        ? "暂无可用模型"
                        : "加载模型中"
                  }
                  options={remote.models.map((option) => ({
                    value: option.key,
                    label: option.label,
                    icon: (
                      <VendorAvatar
                        vendor={option.vendor}
                        name={option.label}
                        seed={option.key}
                        className="size-5 rounded-md text-[10px]"
                      />
                    ),
                    detail: [option.hint, priceLabel(option.pricing)].filter(Boolean).join(" · "),
                  }))}
                  onChange={(modelKey) => updateSettings({ modelKey })}
                />
                {model && !busy && (
                  <ParamsPopover
                    model={model}
                    params={modelParams}
                    refs={refs}
                    onChange={(name, value) =>
                      updateSettings({
                        params: {
                          ...settings.params,
                          [model.key]: { ...modelParams, [name]: value },
                        },
                      })
                    }
                  />
                )}
                {!model && remote.status !== "loading" && (
                  <Button variant="outline" onClick={() => void remote.reload()}>
                    刷新
                  </Button>
                )}
                {here && task && isCancelableTask(task) && (
                  <Button variant="outline" onClick={() => void cancelTasks([task.id])}>
                    取消生成
                  </Button>
                )}
                <ComposerSubmit
                  credits={model ? send.creditsTotal : null}
                  costTitle={`预估积分${send.count > 1 ? `（共 ${send.count} 份）` : ""}${available === null ? "" : `；可用 ${available}`}`}
                  insufficient={available !== null && send.creditsTotal > available}
                  label={sending ? "提交中" : active ? "生成中" : entry ? "生成" : "一键创作"}
                  hint={send.hint}
                  disabled={!send.canSend || !brief.trim() || busy}
                  sending={sending || active}
                  onClick={() => void generate()}
                />
              </div>
            </div>
            <p
              className={cn(
                "text-xs empty:hidden",
                (here && task?.error_message) || send.tone === "bad"
                  ? "text-destructive"
                  : "text-muted-foreground",
              )}
              role="status"
            >
              {(here && task?.error_message) || send.hint}
              {here && draft.canvas && (
                <Link
                  className="block w-fit text-muted-foreground underline underline-offset-4"
                  to={`/canvas/${draft.canvas}`}
                >
                  打开生成画布
                </Link>
              )}
            </p>
            {here && taskIds.length > 1 && (
              <GameSelect
                label="生成结果"
                value={draft.task ?? ""}
                options={taskIds.map((value, index) => ({
                  value,
                  label: `结果 ${index + 1} / ${taskIds.length}`,
                }))}
                onChange={(task) => patch({ task })}
              />
            )}
            {entry ? (
              <Related entry={entry} />
            ) : (
              <>
                {candidate}
                {text && manuscript}
              </>
            )}
          </div>
          {entry && (
            <ToolStage
              key={`${entry.key}:${draft.task ?? ""}`}
              tool={tool}
              ready={!!text || !!(here && media?.url)}
              loading={sending || (here && active)}
              manuscript={manuscript}
              onStart={(value) => {
                changeBrief(brief.trim() ? `${brief}\n${value}` : value);
                inputRef.current?.focus();
              }}
            >
              {candidate}
            </ToolStage>
          )}
        </section>
      )}
      {entry ? (
        !entry.tool && <Related entry={entry} />
      ) : (
        <Gallery query={query} setQuery={setQuery} category={category} setCategory={setCategory} />
      )}
    </main>
  );
}
