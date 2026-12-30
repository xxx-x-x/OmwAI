import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getSaved, listEntries, loadCover, logEntry, saveEntry } from "@/api/inspiration";
import { getToken } from "@/utils/storage/token";
import { Link, useMatch, useNavigate } from "react-router";
import { useComposerStore } from "@/store/composer";
import { needsReplacement, saveInspiration } from "@/utils/home/carry";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Copy,
  Search,
  PanelRight,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { motion, MotionConfig } from "motion/react";
import { toast } from "sonner";
import { animateGallery, cycle, flightDuration } from "@/utils/inspiration-motion";
import { publishedCatalog, sections, selectItems, type Inspiration } from "@/constants/inspiration";
import { STYLE_CATEGORIES } from "@/constants/presets";
import { usePageTitle } from "@/hooks/use-page-title";
import { DURATION, EASE_OUT, EASE_OUT_CSS, TAP, ms } from "@/lib/motion";
import "./inspiration.css";

const storageKey = "omwai:inspiration:saved";
const subtitles: Record<string, string> = {
  youth_film: "Days of Summer",
  neon_punk: "Neon After Dark",
  chinese_ink: "Mountains in Ink",
};

function useCover(item: Inspiration, eager = false) {
  const ref = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState<{ id: string; src: string }>();
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let active = true;
    function fetchImage() {
      void loadCover(item.id)
        .then((src) => {
          if (active) setLoaded({ id: item.id, src });
        })
        .catch(() => {
          if (active) setLoaded({ id: item.id, src: "" });
        });
    }
    if (eager) {
      fetchImage();
      return () => {
        active = false;
      };
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          fetchImage();
        }
      },
      { rootMargin: "300px" },
    );
    observer.observe(node);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [item.id, eager]);
  return { ref, src: loaded?.id === item.id ? loaded.src : undefined };
}

function Thumbnail({ item }: { item: Inspiration }) {
  const { ref, src } = useCover(item);
  return (
    <img
      ref={ref}
      src={src || undefined}
      alt={item.name}
      loading="lazy"
      className="size-full object-cover"
    />
  );
}
const transition = { duration: DURATION.slow, ease: EASE_OUT };
const tab =
  "shrink-0 border-b-2 border-transparent py-2 text-sm text-muted-foreground hover:text-foreground aria-pressed:border-credit aria-pressed:font-semibold aria-pressed:text-foreground";

function readSaved(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    if (Array.isArray(ids)) return ids.filter((id) => typeof id === "string");
  } catch {
    return [];
  }
  return [];
}

function Picture({ item, large = false }: { item: Inspiration; large?: boolean }) {
  const { ref, src } = useCover(item, large);
  const [failed, setFailed] = useState(false);
  if (failed || src === "")
    return (
      <span className="absolute inset-0 grid place-items-center bg-muted text-muted-foreground">
        封面暂不可用
      </span>
    );
  return (
    <motion.img
      alt=""
      ref={ref}
      src={src || undefined}
      loading={large ? "eager" : "lazy"}
      onError={() => setFailed(true)}
      className="absolute inset-0 size-full object-cover"
      whileHover={large ? { scale: 1.035 } : undefined}
      transition={transition}
    />
  );
}

function Cover({ open, featured }: { open: (item: Inspiration) => void; featured: Inspiration[] }) {
  const [current, setCurrent] = useState(0);
  const item = featured[current]!;
  return (
    <section
      aria-label="编辑精选"
      className="grid h-[clamp(420px,65svh,640px)] grid-rows-[2.3fr_1fr] gap-1 md:h-[clamp(400px,60svh,800px)] md:grid-cols-[7fr_3fr] md:grid-rows-1 md:gap-1.5"
    >
      <div data-art={item.id} className="relative overflow-hidden bg-muted text-white">
        <button
          className="absolute inset-0 size-full text-left focus-visible:-outline-offset-4"
          onClick={() => open(item)}
        >
          <Picture key={item.id} item={item} large />
          <motion.span
            key={current}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={transition}
            className="pointer-events-none absolute inset-0 flex flex-col justify-end bg-linear-to-t from-black/75 via-black/15 to-transparent px-[6%] pb-20 lg:pb-12"
          >
            <span className="flex items-center gap-3 text-sm font-medium tabular-nums">
              <span className="h-1 w-9 bg-credit" />
              编辑精选 / 0{current + 1}
            </span>
            <span className="mt-4 font-serif text-4xl font-semibold sm:text-5xl lg:text-7xl">
              {item.name}
            </span>
            <span className="mt-2 font-serif text-xl italic lg:text-3xl" lang="en">
              {subtitles[item.id] ?? item.author ?? item.category}
            </span>
          </motion.span>
        </button>
        <div className="absolute bottom-4 left-[6%] flex items-center gap-3 lg:right-[6%] lg:bottom-12 lg:left-auto">
          <span className="font-mono text-xs tabular-nums">0{current + 1} / 03</span>
          {[ArrowLeft, ArrowRight].map((Icon, index) => (
            <motion.button
              key={index}
              title={index ? "下一幅" : "上一幅"}
              aria-label={index ? "下一幅" : "上一幅"}
              whileTap={TAP}
              className="grid size-10 place-items-center rounded-full border border-white/70 bg-black/25 hover:bg-black/60"
              onClick={() => setCurrent((current + (index ? 1 : 2)) % 3)}
            >
              <Icon size={18} />
            </motion.button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1 md:grid-cols-1 md:grid-rows-2 md:gap-1.5">
        {[1, 2].map((offset) => {
          const index = (current + offset) % 3;
          const other = featured[index]!;
          return (
            <button
              key={offset}
              data-art={other.id}
              title={`切换封面：${other.name}`}
              className="relative overflow-hidden bg-muted text-white focus-visible:-outline-offset-4"
              onClick={() => setCurrent(index)}
            >
              <Picture key={other.id} item={other} large />
              <span className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-linear-to-t from-black/75 to-transparent px-[6%] pt-12 pb-4 font-serif font-semibold md:text-xl lg:pb-7 lg:text-2xl">
                {other.name}
                <ArrowUpRight size={18} />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

type Reading = { items: Inspiration[]; start: Inspiration };
function Detail({
  reading,
  saved,
  toggle,
  close,
}: {
  reading: Reading;
  saved: string[];
  toggle: (id: string) => void;
  close: () => void;
}) {
  const { items, start } = reading;
  const [index, setIndex] = useState(items.indexOf(start));
  const item = items[index]!;
  const { ref: heroRef, src: heroSrc } = useCover(item, true);
  const marked = saved.includes(item.id);
  const [drafts, setDrafts] = useState<Record<string, { subject: string; draft: string }>>({});
  const { subject, draft } = drafts[item.id] ?? { subject: item.subject ?? "", draft: item.prompt };
  const [folded, setFolded] = useState(false);
  const [zoom, setZoom] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useRef<HTMLButtonElement>(null);
  const flight = useRef<ReturnType<typeof animateGallery> | null>(null);
  const closing = useRef(false);
  const [feedback, setFeedback] = useState("");
  const navigate = useNavigate();
  const sending = useComposerStore((state) => state.sending);
  const existing = useComposerStore((state) => state.text);
  const [replacement, setReplacement] = useState<string>();
  const confirming = replacement === existing;
  function createSimilar() {
    if (!text || sending || closing.current) return;
    setFeedback("");
    if (!confirming && needsReplacement(existing, text)) {
      setReplacement(existing);
      return;
    }
    const id = saveInspiration(text);
    if (!id) {
      setFeedback("浏览器无法暂存提示词，请复制后进入创作。");
      return;
    }
    void logEntry(item.id, "remix");
    void navigate(`/?inspiration=${id}`);
  }
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    flight.current = animateGallery(node, start.id, false);
    return () => {
      flight.current?.cancel();
      node.close();
    };
  }, [start]);
  useLayoutEffect(() => {
    const thumb = active.current;
    const rail = thumb?.parentElement;
    if (thumb && rail)
      rail.scrollLeft = thumb.offsetLeft - (rail.clientWidth - thumb.offsetWidth) / 2;
  }, [index, folded]);
  function step(next: number) {
    setReplacement(undefined);
    if (closing.current || next === index) return;
    flight.current?.cancel();
    setZoom(false);
    setFeedback("");
    void logEntry(items[next]!.id, "view");
    setIndex(next);
  }
  async function leave() {
    if (closing.current) return;
    closing.current = true;
    flight.current?.cancel();
    if (!zoom) {
      const exit = animateGallery(dialog.current!, item.id, true);
      flight.current = exit;
      await exit.finished;
    } else {
      await dialog
        .current!.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: flightDuration(true),
          fill: "forwards",
        })
        .finished.catch(() => {});
    }
    close();
  }
  const text = [subject.trim(), draft.trim()].filter(Boolean).join("。");
  const editor = useRef<HTMLTextAreaElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback("提示词已复制");
    } catch {
      editor.current?.focus();
      setFeedback("无法访问剪贴板，请手动复制");
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-label="作品画廊"
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 text-white backdrop:bg-transparent"
      onCancel={(event) => {
        event.preventDefault();
        void leave();
      }}
      onKeyDown={(event) => {
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
          return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          step(cycle(index, event.key === "ArrowLeft" ? -1 : 1, items.length));
        }
      }}
    >
      <div data-panel="none" className="absolute inset-0 bg-black" />
      <div
        className={`relative grid size-full ${folded ? "grid-rows-1" : "grid-rows-[55%_45%] md:grid-cols-[minmax(0,1fr)_clamp(340px,30%,480px)] md:grid-rows-1"}`}
      >
        <div className="grid min-h-0 min-w-0 grid-rows-[3.5rem_minmax(0,1fr)_4.5rem] md:grid-rows-[4.5rem_minmax(0,1fr)_6rem]">
          <div
            data-panel="translateY(-14px)"
            className="flex items-center justify-between px-3 text-sm md:px-7"
          >
            <button onClick={leave} className="flex items-center gap-2 py-3 hover:text-credit">
              <ArrowLeft size={18} />
              返回图墙
            </button>
            <span className="font-mono text-xs tabular-nums">
              {index + 1} / {items.length}
            </span>
            <button
              aria-expanded={!folded}
              aria-controls="inspiration-notes"
              onClick={() => setFolded(!folded)}
              className="flex items-center gap-2 py-3 hover:text-credit"
            >
              <PanelRight size={18} />
              {folded ? "展开" : "收起"}提示词
            </button>
          </div>
          <button
            aria-label={zoom ? "还原图片" : "放大图片"}
            className={`relative mx-3 min-h-0 md:mx-6 ${zoom ? "cursor-zoom-out overflow-hidden" : "cursor-zoom-in"}`}
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              event.currentTarget.style.setProperty(
                "--point",
                event.detail
                  ? `${event.clientX - box.left}px ${event.clientY - box.top}px`
                  : "center",
              );
              setZoom(!zoom);
            }}
          >
            <motion.img
              key={item.id}
              data-hero
              ref={heroRef}
              src={heroSrc || (item.id === start.id ? start.cover : undefined) || undefined}
              alt={item.name}
              initial={false}
              animate={{ scale: zoom ? 2 : 1 }}
              style={{ transformOrigin: zoom ? "var(--point)" : "center" }}
              transition={transition}
              className="absolute inset-0 size-full object-contain"
            />
          </button>
          <div
            data-panel="translateY(14px)"
            className="flex min-w-0 items-center justify-center gap-2 px-2 md:gap-4"
          >
            <button
              title="上一张 (←)"
              aria-label="上一张"
              disabled={items.length === 1}
              className="p-2 hover:text-credit disabled:opacity-30"
              onClick={() => step(cycle(index, -1, items.length))}
            >
              <ChevronLeft />
            </button>
            <div className="relative flex max-w-xl min-w-0 gap-2 overflow-x-auto p-1 [scrollbar-width:none]">
              {items.map((entry, position) => (
                <button
                  key={entry.id}
                  ref={index === position ? active : undefined}
                  aria-current={index === position}
                  title={entry.name}
                  className="h-11 w-9 shrink-0 overflow-hidden rounded opacity-50 hover:opacity-100 aria-current:opacity-100 aria-current:ring-2 aria-current:ring-credit md:h-14 md:w-12"
                  onClick={() => step(position)}
                >
                  <Thumbnail item={entry} />
                </button>
              ))}
            </div>
            <button
              title="下一张 (→)"
              aria-label="下一张"
              disabled={items.length === 1}
              className="p-2 hover:text-credit disabled:opacity-30"
              onClick={() => step(cycle(index, 1, items.length))}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
        <aside
          data-panel="translateX(40px)"
          id="inspiration-notes"
          hidden={folded}
          className="min-w-0 overflow-auto bg-background p-5 text-foreground md:p-8"
        >
          <div key={item.id} className="flex min-h-full flex-col justify-center gap-5">
            <span className="font-mono text-xs text-credit">
              OmwAI /{" "}
              {STYLE_CATEGORIES.find((group) => group.id === item.category)?.label ?? item.category}
            </span>
            <h2 className="font-serif text-3xl font-semibold">{item.name}</h2>
            {item.source && (
              <a className="text-sm underline" href={item.source} target="_blank" rel="noreferrer">
                {item.author || "作品来源"} ↗
              </a>
            )}
            {item.subject && (
              <label className="grid gap-2 text-sm">
                创作主体
                <input
                  className="rounded-md border p-3"
                  value={subject}
                  onChange={(event) => {
                    setFeedback("");
                    setDrafts({ ...drafts, [item.id]: { subject: event.target.value, draft } });
                    setReplacement(undefined);
                  }}
                />
              </label>
            )}
            <label className="grid gap-2 text-sm">
              {item.subject ? "画面描述" : "风格提示词"}
              <textarea
                ref={editor}
                className="min-h-40 resize-y rounded-md border p-3 leading-6"
                value={draft}
                onChange={(event) => {
                  setFeedback("");
                  setDrafts({ ...drafts, [item.id]: { subject, draft: event.target.value } });
                  setReplacement(undefined);
                }}
              />
            </label>
            {confirming && (
              <p role="alert" className="text-sm">
                替换工作台中未发送的草稿？已有参考图会保留。
              </p>
            )}
            <div className="flex flex-wrap gap-2 text-sm">
              <button
                disabled={!text || sending}
                onClick={createSimilar}
                className="flex items-center gap-2 rounded-full bg-foreground px-4 py-3 text-background hover:opacity-80 disabled:opacity-40"
              >
                {confirming ? "确认替换" : "做同款"}
                <ArrowUpRight size={16} />
              </button>
              {confirming ? (
                <button
                  className="rounded-full border px-4 py-3 hover:bg-muted"
                  onClick={() => setReplacement(undefined)}
                >
                  取消
                </button>
              ) : (
                <>
                  <button
                    disabled={!text}
                    onClick={copy}
                    title="复制提示词"
                    aria-label="复制提示词"
                    className="rounded-full border p-3 hover:bg-muted disabled:opacity-40"
                  >
                    <Copy size={16} />
                  </button>
                  <button
                    onClick={() => toggle(item.id)}
                    title={getToken() ? "保存到账号" : "仅保存在当前浏览器"}
                    aria-pressed={marked}
                    className="flex items-center gap-2 rounded-full border px-4 py-3 hover:bg-muted"
                  >
                    <Bookmark size={16} fill={marked ? "currentColor" : "none"} />
                    {marked ? "已收藏" : "收藏"}
                  </button>
                </>
              )}
            </div>
            <span role="status" className="min-h-5 text-sm text-muted-foreground">
              {feedback}
            </span>
          </div>
        </aside>
      </div>
    </dialog>
  );
}

export function Component() {
  usePageTitle("灵感广场");
  const embedded = !!useMatch("/inspiration/explore");
  const [section, setSection] = useState(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const signedIn = !!getToken();
  const [saved, setSaved] = useState(() => (signedIn ? [] : readSaved()));
  const [catalog, setCatalog] = useState(() => publishedCatalog([]));
  const [state, setState] = useState("加载中");
  const [retry, setRetry] = useState(0);
  const saving = useRef(false);
  useEffect(() => {
    let active = true;
    void listEntries()
      .then((rows) => {
        if (active) {
          setCatalog(publishedCatalog(rows));
          setState("");
        }
      })
      .catch(() => {
        if (active) setState("加载失败");
      });
    if (signedIn)
      void getSaved()
        .then((keys) => {
          if (active) setSaved(keys);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [retry, signedIn]);
  const [detail, setDetail] = useState<Reading>();
  const root = useRef<HTMLDivElement>(null);
  const items = selectItems(section, query, category, saved, catalog);
  const featured = catalog.featured;
  const showFeatured = featured.length === 3 && section === 0 && !query.trim() && !category;
  function open(start: Inspiration) {
    void logEntry(start.id, "view");
    const image = root.current?.querySelector<HTMLImageElement>(
      `[data-art="${CSS.escape(start.id)}"] img`,
    );
    const selected = { ...start, cover: image?.currentSrc || image?.src || "" };
    const sequence = showFeatured ? [...featured, ...items] : items;
    setDetail({
      start: selected,
      items: sequence.map((item) => (item.id === start.id ? selected : item)),
    });
  }
  const source =
    section === 1
      ? catalog.templates
      : section === 0
        ? catalog.gallery
        : [...catalog.gallery, ...catalog.templates].filter((item) => saved.includes(item.id));
  const groups = [...new Set(source.map((item) => item.category))].map((id) => ({
    id,
    label: STYLE_CATEGORIES.find((group) => group.id === id)?.label ?? id,
  }));
  function reset(index: number) {
    setSection(index);
    setQuery("");
    setCategory("");
    root.current?.scrollTo(0, 0);
  }
  async function toggle(id: string) {
    if (saving.current) return;
    const next = saved.includes(id) ? saved.filter((value) => value !== id) : [...saved, id];
    if (signedIn) {
      saving.current = true;
      try {
        await saveEntry(id, !saved.includes(id));
        setSaved(next);
      } catch {
        toast.error("收藏同步失败");
      } finally {
        saving.current = false;
      }
      return;
    }
    setSaved(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      toast.error("无法写入浏览器存储，仅本次浏览有效");
    }
  }
  return (
    <MotionConfig reducedMotion="user">
      <div
        ref={root}
        className={`${embedded ? "min-h-0 flex-1 [contain:size] md:rounded-b-[22px]" : "h-dvh"} overflow-auto bg-background text-foreground`}
      >
        <header className="sticky top-0 z-20 grid h-28 grid-cols-[auto_1fr_auto] items-center gap-x-3 border-b bg-background px-[4%] md:flex md:h-20 md:gap-6">
          <h1 className={embedded ? "sr-only" : "font-display text-xl font-black md:text-3xl"}>
            {embedded ? (
              "灵感广场"
            ) : (
              <>
                OmwAI<span className="text-credit">.</span>
              </>
            )}
          </h1>
          <nav
            aria-label="灵感广场"
            className="col-span-full row-start-2 flex justify-between gap-4 md:gap-6"
          >
            {sections.map((name, index) => (
              <button
                className={tab}
                key={name}
                aria-pressed={section === index}
                onClick={() => reset(index)}
              >
                {name}
              </button>
            ))}
          </nav>
          <label
            className={`${embedded ? "col-span-full" : ""} ml-auto flex w-full min-w-0 items-center gap-2 rounded-full border px-3 focus-within:ring-2 md:w-56 lg:w-72`}
          >
            <Search className="shrink-0" size={16} />
            <input
              type="search"
              aria-label="搜索当前栏目"
              className="h-10 w-full min-w-0 text-sm outline-none"
              placeholder="搜索灵感、风格"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                root.current?.scrollTo(0, 0);
              }}
            />
          </label>
          {!embedded && (
            <Link
              to="/"
              className="flex shrink-0 items-center gap-1 rounded-full bg-foreground px-3 py-3 text-xs text-background hover:opacity-80 md:px-5 md:text-sm"
            >
              进入创作
              <ArrowUpRight size={15} />
            </Link>
          )}
        </header>
        <div role={embedded ? undefined : "main"}>
          {showFeatured && <Cover open={open} featured={featured} />}
          <div className="sticky top-28 z-10 flex flex-col gap-2 bg-background px-[4%] py-3 md:top-20 lg:flex-row lg:items-center lg:justify-between lg:gap-8 lg:py-5">
            <h2 className="shrink-0 text-xl font-semibold md:text-2xl">
              {section === 0 ? "探索灵感" : sections[section]}{" "}
              <em className="font-serif font-normal text-credit">
                {["Explore", "Templates", "Saved"][section]}
              </em>
            </h2>
            <div className="flex gap-5 overflow-x-auto">
              {[{ id: "", label: "全部" }, ...groups].map((group) => (
                <button
                  key={group.id}
                  aria-pressed={category === group.id}
                  className={tab}
                  onClick={() => {
                    setCategory(group.id);
                    root.current?.scrollTo(0, 0);
                  }}
                >
                  {group.label}
                </button>
              ))}
            </div>
          </div>
          <div
            className="inspiration-wall columns-2 gap-2 px-[4%] pb-10 md:columns-3 md:gap-4 xl:columns-4"
            style={
              {
                "--enter": ms(DURATION.slow),
                "--leave": ms(DURATION.slowExit),
                "--ease": EASE_OUT_CSS,
              } as React.CSSProperties
            }
          >
            {items.map((item, index) => (
              <button
                key={item.id}
                className={`relative mb-2 block w-full break-inside-avoid overflow-hidden rounded-md bg-muted md:mb-4 ${index % 3 === 0 ? "aspect-4/3" : "aspect-video"}`}
                data-art={item.id}
                onClick={() => open(item)}
              >
                <Picture item={item} />
                <span
                  data-caption
                  className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-linear-to-t from-black/80 to-transparent px-3 pt-6 pb-3 text-sm font-semibold text-white"
                >
                  {item.name}
                  {saved.includes(item.id) && <Bookmark size={15} fill="currentColor" />}
                </span>
              </button>
            ))}
          </div>
          {!items.length && !showFeatured && (
            <div className="flex flex-col items-center gap-4 py-12">
              <p>{state || (section === 2 && !saved.length ? "还没有收藏" : "没有匹配的结果")}</p>
              {state ? (
                <button className="underline" onClick={() => setRetry((value) => value + 1)}>
                  重新加载
                </button>
              ) : (
                <button className="underline" onClick={() => reset(0)}>
                  返回灵感广场
                </button>
              )}
            </div>
          )}
        </div>
        {detail && (
          <Detail
            reading={detail}
            saved={saved}
            toggle={toggle}
            close={() => setDetail(undefined)}
          />
        )}
      </div>
    </MotionConfig>
  );
}
