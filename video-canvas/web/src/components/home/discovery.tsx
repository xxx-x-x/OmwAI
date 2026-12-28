import { useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, Film, Image } from "lucide-react";
import { DialogSession } from "@/components/dialog-session";
import { ModelRadar } from "@/components/home/model-radar";
import { Segmented } from "@/components/home/segmented";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  cases,
  draftAction,
  promotions,
  templates,
  type DiscoveryItem,
} from "@/constants/home-discovery";
import { DURATION, EASE_OUT_CSS, ms } from "@/lib/motion";
import { videoEdition } from "@/constants/model-radar";
import { useComposerStore } from "@/store/composer";

const categories = ["全部", ...new Set(cases.map((item) => item.category))].map((label) => ({
  label,
  value: label,
}));
const tileClass =
  "group focus-visible:ring-ring min-w-0 cursor-pointer rounded-lg text-left focus-visible:ring-2 motion-safe:active:scale-[.96]";
const press = { transition: `transform ${ms(DURATION.fast)} ${EASE_OUT_CSS}` };

function Cover({ item }: { item: DiscoveryItem }) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <span className="bg-muted text-muted-foreground absolute inset-0 grid place-items-center">
        {item.category}
      </span>
    );
  return (
    <img
      loading="lazy"
      alt=""
      src={item.cover}
      onError={() => setFailed(true)}
      className="absolute inset-0 size-full object-cover motion-safe:group-hover:scale-[1.03]"
      style={{ transition: `transform ${ms(DURATION.base)} ${EASE_OUT_CSS}` }}
    />
  );
}

function Tiles({
  items,
  show,
  template = false,
}: {
  items: DiscoveryItem[];
  show: (item: DiscoveryItem) => void;
  template?: boolean;
}) {
  return (
    <div
      className={`grid gap-x-4 gap-y-6 lg:grid-cols-4 ${template ? "sm:grid-cols-2" : "grid-cols-2"}`}
    >
      {items.map((item) => {
        const Icon = item.kind === "video" ? Film : Image;
        return (
          <button
            type="button"
            key={item.title}
            style={press}
            className={tileClass}
            onClick={() => show(item)}
          >
            <span
              className={`bg-muted relative block overflow-hidden rounded-lg ${template ? "aspect-video" : "aspect-[16/10]"}`}
            >
              <Cover item={item} />
              <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/65 px-2 py-1 text-xs text-white">
                <Icon className="size-3" />
                {item.kind === "video" ? "视频" : "图片"}
              </span>
            </span>
            <span className="mt-2 flex items-center justify-between gap-2 text-sm font-medium">
              {item.title}
              <span className="text-muted-foreground hidden text-xs font-normal sm:inline">
                {item.category}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Preview({ item, apply }: { item: DiscoveryItem; apply: (text: string) => void }) {
  const [text, setText] = useState(item.prompt);
  const [confirming, setConfirming] = useState(false);
  function submit() {
    const action = draftAction(useComposerStore.getState().text, text);
    if (action === "disabled") return;
    if (action === "confirm" && !confirming) {
      setConfirming(true);
      return;
    }
    apply(text);
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>{item.title}</DialogTitle>
        <DialogDescription>{item.idea}</DialogDescription>
      </DialogHeader>
      <div className="bg-muted relative aspect-video max-h-[34dvh] overflow-hidden rounded-lg">
        <Cover item={item} />
        <span className="absolute right-2 bottom-2 rounded-full bg-black/60 px-2 py-1 text-xs text-white">
          风格示意
        </span>
      </div>
      <label className="grid gap-2 text-sm">
        提示词
        <textarea
          value={text}
          rows={4}
          onChange={(event) => {
            setText(event.target.value);
            setConfirming(false);
          }}
          className="bg-muted focus-visible:ring-ring w-full resize-y rounded-lg p-3 text-base leading-relaxed focus-visible:ring-2 sm:text-sm"
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span role="status" className="text-muted-foreground text-sm">
          {confirming ? "替换当前草稿？" : item.kind === "video" ? "视频生成" : "图片生成"}
        </span>
        <div className="flex gap-2">
          {confirming && (
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              取消
            </Button>
          )}
          <Button disabled={!text.trim()} onClick={submit}>
            {confirming ? "确认替换" : "做同款"}
          </Button>
        </div>
      </div>
    </>
  );
}

export function Discovery({ focusComposer }: { focusComposer: () => void }) {
  const [category, setCategory] = useState("全部");
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<DiscoveryItem>(promotions[0]!.item);
  const [open, setOpen] = useState(false);
  const pending = useRef<string | null>(null);
  const filtered = category === "全部" ? cases : cases.filter((item) => item.category === category);
  function show(item: DiscoveryItem) {
    pending.current = null;
    setSelected(item);
    setOpen(true);
  }
  return (
    <div className="mt-9 grid min-w-0 gap-8">
      <section
        aria-label="创作专题"
        className="flex snap-x gap-4 overflow-x-auto p-1 md:grid md:grid-cols-[2fr_1fr_1fr]"
      >
        {promotions.map(({ item, label, title }) => (
          <button
            key={title}
            type="button"
            className={`${tileClass} relative isolate h-32 w-4/5 shrink-0 snap-start overflow-hidden bg-black p-4 text-white md:w-auto`}
            style={press}
            onClick={() => show(item)}
          >
            <Cover item={item} />
            <span className="absolute inset-0 bg-linear-to-r from-black/85 via-black/45 to-transparent" />
            <span className="relative flex items-center gap-1 text-xs">
              {label}
              <ArrowUpRight className="size-4" />
            </span>
            <span className="relative mt-2 block text-lg font-semibold lg:text-xl lg:group-first:text-2xl">
              {title}
            </span>
          </button>
        ))}
      </section>
      <section className="grid min-w-0 gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">精选案例</h2>
          <Segmented
            variant="pill"
            label="案例分类"
            value={category}
            options={categories}
            onChange={(value) => {
              setCategory(value);
              setExpanded(false);
            }}
          />
        </div>
        <Tiles items={expanded ? filtered : filtered.slice(0, 4)} show={show} />
        {filtered.length > 4 && (
          <Button
            className="justify-self-center"
            variant="ghost"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "收起案例" : "更多案例"}
            <ChevronDown className={expanded ? "rotate-180" : ""} />
          </Button>
        )}
      </section>
      <ModelRadar focusComposer={focusComposer} edition={videoEdition} />
      <section className="grid min-w-0 gap-4">
        <h2 className="text-xl font-semibold">热门模板</h2>
        <Tiles items={templates} template show={show} />
      </section>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(visible) => {
          if (visible || pending.current === null) return;
          const composer = useComposerStore.getState();
          composer.setMode(selected.kind);
          composer.fill(pending.current);
          pending.current = null;
          focusComposer();
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogSession open={open}>
            <Preview
              item={selected}
              apply={(text) => {
                pending.current = text;
                setOpen(false);
              }}
            />
          </DialogSession>
        </DialogContent>
      </Dialog>
    </div>
  );
}
