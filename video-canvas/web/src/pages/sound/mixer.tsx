import { useEffect, useRef, useState } from "react";
import { Download, Pause, Play, Repeat, RotateCcw, Square, AudioLines } from "lucide-react";
import { motion } from "motion/react";
import { DURATION, EASE_OUT } from "@/lib/motion";
import { Button } from "@/components/ui/button";
import { SaveAsset } from "@/pages/game/library";
import { adjustRange } from "./trim";
import { bands, connectMix, mixdown, selection } from "./processing";

function waveform(data: Float32Array) {
  const bars = Math.min(1000, data.length);
  return Array.from({ length: bars }, (_, index) => {
    let peak = 0;
    const limit = Math.floor(((index + 1) * data.length) / bars);
    for (let sample = Math.floor((index * data.length) / bars); sample < limit; sample++) {
      peak = Math.max(peak, Math.abs(data[sample]));
    }
    const height = Math.max(0.5, Math.min(48, peak * 48));
    return `M${((index + 0.5) * 1000) / bars} ${50 - height}v${height * 2}`;
  }).join(" ");
}

const flat = [0, 0, 0, 0];
const toneLabels = [
  ...bands.map(({ label, frequency }) => `${label} · ${frequency} Hz`),
  "输出增益",
];

export function Mixer({
  audio,
  active,
  name,
}: {
  audio: AudioBuffer;
  active: boolean;
  name: string;
}) {
  const [paths] = useState(() =>
    Array.from({ length: audio.numberOfChannels }, (_, channel) =>
      waveform(audio.getChannelData(channel)),
    ),
  );
  const [range, setRange] = useState([0, audio.duration, 0, 0]);
  const [start, end] = range;
  const duration = end - start;
  const [levels, setLevels] = useState(flat);
  const [reverse, setReverse] = useState(false);
  const [loop, setLoop] = useState(false);
  const [bypass, setBypass] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ url: string; peak: number }>();
  const context = useRef<AudioContext | null>(null);
  const mix = useRef<ReturnType<typeof connectMix> | null>(null);
  const head = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLOutputElement>(null);
  const offset = useRef(0);
  const started = useRef(0);
  const frame = useRef(0);
  const renderVersion = useRef(0);
  const filename = `${name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[\\/:*?"<>|]/g, "_")}-mix.wav`;

  useEffect(
    () => () => {
      renderVersion.current++;
      cancelAnimationFrame(frame.current);
      if (mix.current) mix.current.player.onended = null;
      void context.current?.close();
      context.current = null;
    },
    [],
  );
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url);
    },
    [result],
  );
  useEffect(() => {
    if (!active) mix.current?.player.stop();
  }, [active]);

  function position(seconds: number) {
    offset.current = seconds;
    if (head.current)
      head.current.style.left = `${(100 * (reverse ? end - seconds : start + seconds)) / audio.duration}%`;
    if (clock.current) clock.current.value = seconds.toFixed(3);
  }
  function stop(pause = false) {
    cancelAnimationFrame(frame.current);
    if (mix.current) {
      mix.current.player.onended = null;
      mix.current.player.stop();
      mix.current = null;
    }
    setPlaying(false);
    if (!pause) position(0);
  }
  function play() {
    if (playing) return stop(true);
    try {
      const engine = (context.current ??= new AudioContext({ sampleRate: audio.sampleRate }));
      void engine.resume().catch(() => setError("浏览器无法启动音频设备"));
      const chain = connectMix(engine, selection(audio, range, reverse), bypass ? flat : levels);
      chain.player.loop = loop;
      chain.player.onended = () => stop();
      mix.current = chain;
      started.current = engine.currentTime - offset.current;
      chain.player.start(0, offset.current);
      setPlaying(true);
      setError("");
      function tick() {
        const elapsed = engine.currentTime - started.current;
        position(chain.player.loop ? elapsed % duration : Math.min(elapsed, duration));
        frame.current = requestAnimationFrame(tick);
      }
      tick();
    } catch {
      setError("试听失败，请检查音频设备");
    }
  }
  function changeRange(index: number, value: number) {
    stop();
    setResult(undefined);
    setRange(adjustRange(range, index, value, audio.sampleRate, audio.duration));
  }
  async function render() {
    const version = ++renderVersion.current;
    setBusy(true);
    setError("");
    try {
      const { peak, wav } = await mixdown(selection(audio, range, reverse), levels);
      if (version !== renderVersion.current) return;
      setResult({ peak, url: URL.createObjectURL(new Blob([wav], { type: "audio/wav" })) });
    } catch {
      setError("混音导出失败，请缩短选区后重试");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5 text-sm tabular-nums">
      <div className="flex flex-wrap items-center gap-2 border-y border-chrome-border py-2">
        <Button
          size="icon"
          title={playing ? "暂停" : "播放选区"}
          aria-label={playing ? "暂停" : "播放选区"}
          onClick={play}
        >
          {playing ? <Pause /> : <Play />}
        </Button>
        <Button size="icon" variant="ghost" title="停止" aria-label="停止" onClick={() => stop()}>
          <Square />
        </Button>
        <Button
          size="icon"
          variant={loop ? "secondary" : "ghost"}
          aria-pressed={loop}
          title="循环试听"
          aria-label="循环试听"
          onClick={() => {
            if (mix.current) {
              mix.current.player.loop = !loop;
              if (context.current) started.current = context.current.currentTime - offset.current;
            }
            setLoop(!loop);
          }}
        >
          <Repeat className={loop ? "text-beam" : ""} />
        </Button>
        <span className="font-mono">
          <output ref={clock} className="text-beam">
            0.000
          </output>{" "}
          / {duration.toFixed(3)} s
        </span>
        <span className="ml-auto text-xs text-muted-foreground">
          {paths.length === 2 ? "立体声" : "单声道"} · {audio.sampleRate / 1000} kHz · WAV 16 bit
        </span>
      </div>
      <fieldset disabled={busy} className="min-w-0 space-y-5">
        <div className="flex justify-between font-mono text-xs text-muted-foreground">
          {[0, 1, 2, 3, 4].map((mark) => (
            <span key={mark}>{((mark * audio.duration) / 4).toFixed(2)}s</span>
          ))}
        </div>
        <div className="relative mx-2 rounded-md bg-muted">
          {paths.map((path, index) => (
            <svg
              key={index}
              viewBox="0 0 1000 100"
              preserveAspectRatio="none"
              className="h-24 w-full border-b border-chrome-border"
              aria-label={index ? "右声道波形" : paths.length === 1 ? "单声道波形" : "左声道波形"}
              role="img"
            >
              <path d={path} className="stroke-muted-foreground" strokeWidth="0.85" />
            </svg>
          ))}
          <div
            className="pointer-events-none absolute inset-y-0 border-x-2 border-beam bg-beam/15"
            style={{
              left: `${(100 * start) / audio.duration}%`,
              width: `${(100 * duration) / audio.duration}%`,
            }}
          />
          <div
            ref={head}
            className="pointer-events-none absolute inset-y-0 w-px bg-foreground"
            style={{ left: `${(100 * (reverse ? end : start)) / audio.duration}%` }}
          />
          {[start, end].map((value, index) => (
            <button
              type="button"
              key={index}
              title={index ? "拖动终点" : "拖动起点"}
              aria-label={index ? "拖动终点" : "拖动起点"}
              className={`absolute h-1/2 w-6 -translate-x-1/2 cursor-ew-resize touch-none focus-visible:outline-beam ${index ? "bottom-0" : "top-0"}`}
              style={{ left: `${(100 * value) / audio.duration}%` }}
              onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
              onPointerMove={(event) => {
                if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                const bounds = event.currentTarget.parentElement!.getBoundingClientRect();
                changeRange(index, (audio.duration * (event.clientX - bounds.left)) / bounds.width);
              }}
              onKeyDown={(event) => {
                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                event.preventDefault();
                changeRange(
                  index,
                  value + (event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 0.1 : 0.001),
                );
              }}
            >
              <span
                className={`absolute left-1/2 h-6 w-3 -translate-x-1/2 rounded-sm bg-beam ${index ? "bottom-0" : "top-0"}`}
              />
            </button>
          ))}
        </div>
        <div className="grid gap-6 md:grid-cols-2 md:gap-10">
          <section className="space-y-3">
            <div className="flex h-8 items-center justify-between">
              <h3 className="font-semibold">选区与包络</h3>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={reverse}
                  onChange={() => {
                    stop();
                    setReverse(!reverse);
                    setResult(undefined);
                  }}
                />
                反向
              </label>
            </div>
            {["起点", "终点", "淡入", "淡出"].map((label, index) => (
              <label key={label} className="flex items-center gap-3">
                {label}
                <input
                  className="min-w-0 flex-1 accent-foreground"
                  type="range"
                  min={0}
                  max={index < 2 ? audio.duration : duration}
                  step="any"
                  value={range[index]}
                  onChange={(event) => changeRange(index, event.target.valueAsNumber)}
                />
                <span className="w-20 text-right font-mono text-xs">
                  {range[index].toFixed(3)} s
                </span>
              </label>
            ))}
          </section>
          <section className="space-y-3">
            <div className="flex h-8 items-center justify-between">
              <h3 className="font-semibold">三段均衡</h3>
              <Button
                size="sm"
                variant={bypass ? "secondary" : "ghost"}
                aria-pressed={bypass}
                title="试听时旁通均衡与输出增益"
                onClick={() => {
                  mix.current?.update(bypass ? levels : flat);
                  setBypass(!bypass);
                }}
              >
                <AudioLines />
                {bypass ? "旁通中" : "旁通对比"}
              </Button>
            </div>
            {toneLabels.map((label, index) => (
              <label key={label} className="flex items-center gap-2">
                <span className="w-28 text-xs">{label}</span>
                <input
                  className="min-w-0 flex-1 accent-beam"
                  type="range"
                  min={index === 3 ? -24 : -12}
                  max={12}
                  step={0.5}
                  value={levels[index]}
                  onChange={(event) => {
                    const next = [...levels];
                    next[index] = event.target.valueAsNumber;
                    setLevels(next);
                    setResult(undefined);
                    if (!bypass) mix.current?.update(next);
                  }}
                />
                <span className="w-16 text-right font-mono text-xs">
                  {levels[index].toFixed(1)} dB
                </span>
              </label>
            ))}
          </section>
        </div>
        <div className="flex flex-wrap gap-2 border-t border-chrome-border pt-4">
          <Button
            variant="ghost"
            onClick={() => {
              stop();
              setRange([0, audio.duration, 0, 0]);
              setReverse(false);
              setLevels(flat);
              setBypass(false);
              setResult(undefined);
              setError("");
            }}
          >
            <RotateCcw />
            重置参数
          </Button>
          <Button
            className="ml-auto"
            disabled={busy || bypass}
            title={bypass ? "请先关闭旁通对比" : "渲染选区"}
            onClick={() => void render()}
          >
            {busy ? "正在渲染…" : "渲染 WAV"}
          </Button>
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {result && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: DURATION.base, ease: EASE_OUT }}
          className="flex flex-wrap items-center gap-4"
        >
          <span
            role="status"
            className={result.peak > 0 ? "text-destructive" : "text-muted-foreground"}
          >
            峰值 {result.peak === -Infinity ? "-∞" : result.peak.toFixed(2)} dBFS{" "}
            {result.peak > 0 && "· 已削波，请降低增益"}
          </span>
          <a
            className="ml-auto inline-flex items-center gap-2"
            href={result.url}
            download={filename}
          >
            <Download className="size-4" />
            下载 WAV
          </a>
          <SaveAsset key={result.url} source={result.url} name={filename} />
        </motion.div>
      )}
    </div>
  );
}
