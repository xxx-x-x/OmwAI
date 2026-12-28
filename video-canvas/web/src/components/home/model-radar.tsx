import { useState } from "react";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { VendorAvatar } from "@/components/admin-ui/vendor-avatar";
import { Button } from "@/components/ui/button";
import { radarEntries, type RadarEdition } from "@/constants/model-radar";
import { useRemoteModels } from "@/hooks/use-models";
import { useComposerStore } from "@/store/composer";
import { priceLabel } from "@/utils/pricing/quote";

const covers = ["023-steampunk", "037-ukiyo_e", "028-wasteland_road"];

function SampleVideo({ src, poster, title }: { src: string; poster: string; title: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <img src={poster} alt={title} className="aspect-video w-full object-contain" />
  ) : (
    <video
      className="aspect-video w-full bg-black object-contain"
      controls
      muted
      playsInline
      preload="none"
      aria-label={title}
      poster={poster}
      src={src}
      onError={() => setFailed(true)}
    />
  );
}

export function ModelRadar({
  focusComposer,
  edition,
}: {
  focusComposer: () => void;
  edition?: RadarEdition;
}) {
  const { models, status } = useRemoteModels("video");
  const [selected, setSelected] = useState("");
  const { entries, source, prompt } = radarEntries(models, edition);
  const index = Math.max(
    0,
    entries.findIndex((entry) => entry.model.key === selected),
  );
  const active = entries[index];
  if (!active || status !== "ready") return null;
  const { model, sample } = active;
  const refs = model.capabilities.refs;
  const features = [
    refs.image?.on && "图片参考",
    refs.video?.on && "视频参考",
    refs.audio?.on && "音频参考",
    ...(model.tags ?? []),
  ].filter(Boolean);
  function choose(key: string) {
    if (!models.some((item) => item.key === key)) return;
    const composer = useComposerStore.getState();
    composer.setMode("video");
    composer.setModel("video", key);
    focusComposer();
  }
  return (
    <section aria-label="模型风向标" className="grid gap-4">
      <h2 className="text-xl font-semibold">模型风向标</h2>
      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <div className="relative isolate flex min-h-64 min-w-0 flex-col justify-end overflow-hidden rounded-lg bg-black text-white">
          {sample?.video ? (
            <SampleVideo
              key={sample.video}
              src={sample.video}
              poster={sample.poster}
              title={model.label}
            />
          ) : (
            <>
              <img
                loading="lazy"
                alt=""
                src={sample?.poster || `/presets/style/${covers[index]}.webp`}
                className="absolute inset-0 -z-20 size-full object-cover"
              />
              <div className="absolute inset-0 -z-10 bg-linear-to-tr from-black via-black/60 to-black/10" />
              {!sample?.poster && (
                <span className="absolute top-3 right-3 rounded-full bg-black/60 px-3 py-1 text-xs">
                  风格示意
                </span>
              )}
            </>
          )}
          <div className="grid justify-items-start gap-2 p-6" aria-live="polite">
            <span className="text-sm">{model.vendor || "视频生成"}</span>
            <h3 className="max-w-full text-2xl font-semibold wrap-anywhere md:text-3xl">
              {model.label}
            </h3>
            {model.hint && <p className="text-sm wrap-anywhere">{model.hint}</p>}
            {features.length > 0 && (
              <p className="text-sm wrap-anywhere">
                {[...new Set(features)].slice(0, 4).join(" · ")}
              </p>
            )}
            <Button
              className="mt-2 rounded-full bg-white text-black hover:bg-white/90"
              onClick={() => choose(model.key)}
            >
              使用模型 <ArrowUpRight />
            </Button>
          </div>
        </div>
        <div className="flex min-w-0 flex-col justify-center gap-2">
          <h3 className="px-3 font-medium">{source ? `全球${source.task}榜` : "视频模型推荐"}</h3>
          {entries.map((entry) => (
            <button
              key={entry.model.key}
              type="button"
              aria-pressed={entry === active}
              onClick={() => setSelected(entry.model.key)}
              className="hover:bg-muted/60 aria-pressed:bg-muted focus-visible:ring-ring flex items-center gap-3 rounded-lg p-3 text-left focus-visible:ring-2"
            >
              {entry.sample && (
                <span className="font-semibold tabular-nums">{entry.sample.rank}</span>
              )}
              <VendorAvatar
                vendor={entry.model.vendor}
                name={entry.model.label}
                seed={entry.model.key}
                className="size-10 shrink-0 rounded-lg"
              />
              <span className="grid min-w-0 gap-1">
                <span className="truncate font-medium">{entry.model.label}</span>
                <span className="text-muted-foreground truncate text-xs tabular-nums">
                  {priceLabel(entry.model.pricing)}
                </span>
              </span>
            </button>
          ))}
          {source && (
            <a
              className="text-muted-foreground px-3 text-xs underline"
              href={source.url}
              target="_blank"
              rel="noreferrer"
            >
              {source.name} · {source.date}
            </a>
          )}
        </div>
      </div>
      {prompt && (
        <details className="group border-y py-3">
          <summary className="flex cursor-pointer list-none items-center justify-between font-medium">
            同题对比
            <ChevronDown className="size-4 group-open:rotate-180" />
          </summary>
          <p className="my-4 text-sm">{prompt}</p>
          <div className="grid gap-4 md:grid-cols-3">
            {entries.map(
              (entry) =>
                entry.sample && (
                  <div key={entry.model.key} className="min-w-0">
                    <SampleVideo
                      src={entry.sample.video}
                      poster={entry.sample.poster}
                      title={entry.model.label}
                    />
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="truncate">{entry.model.label}</span>
                      <Button variant="outline" onClick={() => choose(entry.model.key)}>
                        使用模型
                      </Button>
                    </div>
                  </div>
                ),
            )}
          </div>
        </details>
      )}
    </section>
  );
}
