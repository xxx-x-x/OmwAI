import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  AudioPosition,
  usePlaybackControls,
  useZoom,
  WaveformTimescale,
  WaveformTracks,
  WaveformClipHeaders,
  WaveformFades,
  WaveformSelection,
  WaveformPlayhead,
  useIsPlaying,
} from "@waveform-playlist/browser";
import {
  WaveformRoot,
  WaveformLoopRegion,
  WaveformTrackControls,
  TrackName,
  TrackMuteButton,
  TrackSoloButton,
  TrackVolumeSlider,
  TrackPanSlider,
  ClipInteractionProvider,
  WebAudioProvider,
  useCreateArrangement,
  useArrangementTracks,
  useUndoRedo,
  useArrangement,
  useClipSplitting,
  useEditorControls,
  useMixer,
  useTimeline,
  useLoop,
} from "@waveform-playlist/browser/web-audio";
import { useToneAdapter } from "@waveform-playlist/browser/tone-adapter";
import {
  useOutputMeter,
  useDynamicEffects,
  useTrackDynamicEffects,
  useActiveEffects,
} from "@waveform-playlist/browser/tone";
import { createClipFromSeconds, createTrack } from "@waveform-playlist/core";
import {
  FolderOpen,
  Plus,
  Power,
  Redo2,
  Undo2,
  X,
  ArrowUp,
  ArrowDown,
  Play,
  Pause,
  Square,
  Repeat,
  ZoomIn,
  ZoomOut,
  Scissors,
  AudioLines,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AssetPickerDialog } from "@/components/assets/asset-picker-dialog";
import { Output, Recorder } from "./output";
import { decodeSource } from "./master";
import { applyEnvelope, envelope, type Point } from "./envelope";
import { projects, restoreTracks, snapshot, type Project, type Preset } from "./project";

type Rack = ReturnType<typeof useDynamicEffects>;
const effectNames: Record<string, string> = {
  reverb: "混响",
  freeverb: "自由混响",
  jcReverb: "空间混响",
  feedbackDelay: "反馈延迟",
  pingPongDelay: "乒乓延迟",
  chorus: "合唱",
  phaser: "移相",
  tremolo: "震音",
  vibrato: "颤音",
  autoPanner: "自动声像",
  autoFilter: "自动滤波",
  autoWah: "自动哇音",
  eq3: "三段均衡",
  distortion: "失真",
  bitCrusher: "比特压缩",
  chebyshev: "切比雪夫失真",
  compressor: "压缩器",
  limiter: "限制器",
  gate: "噪声门",
  stereoWidener: "立体声扩展",
};
const labels: Record<string, string> = {
  wet: "干湿比",
  low: "低频",
  mid: "中频",
  high: "高频",
  lowFrequency: "低频分界",
  highFrequency: "高频分界",
  feedback: "反馈",
  delayTime: "延迟",
  frequency: "频率",
  attack: "启动",
  release: "释放",
  threshold: "阈值",
  ratio: "压缩比",
  knee: "拐点",
  width: "宽度",
  depth: "深度",
  decay: "衰减",
  preDelay: "预延迟",
  roomSize: "空间大小",
  dampening: "阻尼",
  spread: "扩散",
  bits: "位深",
  distortion: "失真量",
  order: "阶数",
  baseFrequency: "基频",
  octaves: "八度",
  sensitivity: "灵敏度",
  stages: "级数",
  type: "类型",
  oversample: "过采样",
  Q: "品质因数",
};

function Timeline() {
  return (
    <WaveformRoot>
      <WaveformTimescale />
      <WaveformLoopRegion />
      <WaveformTrackControls width={144}>
        <div className="flex h-full min-w-0 flex-col justify-center gap-1 bg-chrome px-2 text-xs text-foreground">
          <TrackName />
          <div className="flex gap-1 [&_button]:flex-1 [&_button]:rounded-md! [&_button]:border-chrome-border! [&_button]:bg-muted! [&_button]:text-foreground! [&_button[aria-pressed=true]]:bg-beam/20!">
            <TrackMuteButton label={(name) => `静音 ${name}`}>静音</TrackMuteButton>
            <TrackSoloButton label={(name) => `独奏 ${name}`}>独奏</TrackSoloButton>
          </div>
          <TrackVolumeSlider label={(name) => `音量 ${name}`} />
          <TrackPanSlider label={(name) => `声像 ${name}`} />
        </div>
      </WaveformTrackControls>
      <WaveformTracks>
        <WaveformClipHeaders />
        <WaveformFades />
      </WaveformTracks>
      <WaveformSelection />
      <WaveformPlayhead />
    </WaveformRoot>
  );
}
function timelineTheme() {
  if (typeof document === "undefined") return {};
  const style = getComputedStyle(document.documentElement);
  const color = (name: string) => style.getPropertyValue(`--${name}`).trim();
  const background = color("background"),
    text = color("foreground"),
    accent = color("beam"),
    surface = color("muted"),
    border = color("chrome-border");
  return {
    backgroundColor: background,
    surfaceColor: surface,
    borderColor: border,
    textColor: text,
    textColorMuted: color("muted-foreground"),
    timeColor: text,
    timescaleBackgroundColor: surface,
    playheadColor: accent,
    waveFillColor: accent,
    waveOutlineColor: accent,
    selectedWaveFillColor: text,
    selectedWaveOutlineColor: text,
    selectedTrackControlsBackground: surface,
    selectedTrackBackground: surface,
    clipHeaderBackgroundColor: surface,
    clipHeaderBorderColor: border,
    clipHeaderTextColor: text,
    sliderThumbColor: accent,
    sliderTrackColor: border,
  };
}
type TracksRack = ReturnType<typeof useTrackDynamicEffects>;
type Chain = Pick<
  Rack,
  | "addEffect"
  | "removeEffect"
  | "updateParameter"
  | "toggleBypass"
  | "reorderEffects"
  | "effects"
  | "availableEffects"
>;
function chain(master: Rack, tracks: TracksRack, id: string): Chain {
  if (!id) return master;
  return {
    effects: tracks.getTrackEffects(id),
    availableEffects: tracks.availableEffects,
    addEffect: (effect) => tracks.addEffectToTrack(id, effect),
    removeEffect: (instance) => tracks.removeEffectFromTrack(id, instance),
    updateParameter: (instance, param, value) =>
      tracks.updateTrackEffectParameter(id, instance, param, value),
    toggleBypass: (instance) => tracks.toggleBypass(id, instance),
    reorderEffects: (from, to) => tracks.reorderTrackEffects(id, from, to),
  };
}
async function applyEffects(target: Chain, presets: Preset[]) {
  for (const preset of presets) {
    const instance = await target.addEffect(preset.effectId);
    for (const [key, value] of Object.entries(preset.params))
      target.updateParameter(instance, key, value);
    if (preset.bypassed) target.toggleBypass(instance);
  }
}

function Spectrum({ rack }: { rack: Rack }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const history = useRef<HTMLCanvasElement>(null);
  const meters = useRef<HTMLDivElement>(null);
  const { isPlaying } = useIsPlaying();
  const { meter } = useOutputMeter({ isPlaying, updateRate: 24 });
  useEffect(
    () =>
      meter.subscribe(({ levels }) => {
        meters.current?.querySelectorAll("meter").forEach((bar, index) => {
          bar.value = levels[index] ?? 0;
        });
      }),
    [meter],
  );
  const { analyserRef } = rack;
  useEffect(() => {
    const surface = canvas.current;
    const brush = surface?.getContext("2d");
    if (!surface || !brush) return;
    brush.clearRect(0, 0, surface.width, surface.height);
    if (!isPlaying) return;
    brush.fillStyle = getComputedStyle(surface).color;
    const scroll = history.current?.getContext("2d");
    if (scroll) scroll.fillStyle = brush.fillStyle;
    let frame = 0;
    function draw() {
      const values = analyserRef.current?.getValue();
      if (values && brush) {
        const bins = values instanceof Float32Array ? values : values[0];
        brush.clearRect(0, 0, 640, 100);
        if (scroll) {
          scroll.drawImage(scroll.canvas, -2, 0);
          scroll.clearRect(638, 0, 2, 160);
        }
        for (let bar = 0; bar < 80; bar++) {
          const start = Math.floor(bins.length ** (bar / 80));
          const end = Math.max(start + 1, Math.floor(bins.length ** ((bar + 1) / 80)));
          let peak = -90;
          for (let index = start; index < end; index++) peak = Math.max(peak, bins[index]);
          const height = Math.min(100, ((peak + 90) * 100) / 90);
          brush.fillRect(bar * 8, 100 - height, 6, height);
          if (scroll) {
            scroll.globalAlpha = height / 100;
            scroll.fillRect(638, 158 - bar * 2, 2, 2);
            scroll.globalAlpha = 1;
          }
        }
      }
      frame = requestAnimationFrame(draw);
    }
    draw();
    return () => cancelAnimationFrame(frame);
  }, [analyserRef, isPlaying]);
  return (
    <>
      <div ref={meters} className="grid gap-1">
        {["L", "R"].map((label) => (
          <label key={label} className="flex items-center gap-2 text-xs">
            {label}
            <meter className="w-full" min={0} max={1} high={0.9} optimum={0.5} value={0} />
          </label>
        ))}
      </div>
      <canvas
        ref={canvas}
        width={640}
        height={100}
        aria-label="主输出实时频谱"
        className="h-20 w-full bg-muted/50 text-beam"
      />
      <canvas
        ref={history}
        aria-label="滚动声谱图"
        width={640}
        height={160}
        className="h-28 w-full bg-muted/50"
      />
    </>
  );
}

function EffectsRack({ rack, track, owner }: { rack: Chain; track: string; owner?: string }) {
  const key = `${owner}:sound-effects`;
  const [presets, setPresets] = useState<{ name: string; effects: Preset[] }[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "[]");
    } catch {
      return [];
    }
  });
  function storePreset() {
    const name = window.prompt("效果预设名称")?.trim();
    if (!name) return;
    const next = [
      {
        name,
        effects: effects.map(({ effectId, params, bypassed }) => ({
          effectId,
          params: { ...params },
          bypassed,
        })),
      },
      ...presets.filter((item) => item.name !== name),
    ].slice(0, 30);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setPresets(next);
    } catch {
      setError("预设保存失败");
    }
  }
  const effects = useActiveEffects(rack.effects);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  async function add(id: string) {
    setAdding(true);
    setError("");
    try {
      await rack.addEffect(id);
    } catch {
      setError("效果器加载失败");
    } finally {
      setAdding(false);
    }
  }
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{track || "主输出"}效果链</h2>
        {owner && (
          <>
            <Button
              size="sm"
              variant="ghost"
              disabled={!effects.length || adding}
              onClick={storePreset}
            >
              保存预设
            </Button>
            <select
              className="max-w-full rounded-md bg-muted p-2"
              aria-label="追加预设"
              value=""
              disabled={!presets.length || adding}
              onChange={(event) => {
                setAdding(true);
                void applyEffects(rack, presets[Number(event.target.value)].effects)
                  .catch(() => setError("预设加载失败"))
                  .finally(() => setAdding(false));
              }}
            >
              <option value="" disabled>
                追加预设
              </option>
              {presets.map((item, index) => (
                <option key={item.name} value={index}>
                  {item.name}
                </option>
              ))}
            </select>
          </>
        )}
        <select
          aria-label="添加效果器"
          disabled={adding}
          className="max-w-full rounded-md border bg-background px-3 py-2"
          value=""
          onChange={(event) => void add(event.target.value)}
        >
          <option value="" disabled>
            {adding ? "加载中…" : "+ 添加效果器"}
          </option>
          {rack.availableEffects.map((effect) => (
            <option key={effect.id} value={effect.id}>
              {effectNames[effect.id] ?? effect.name}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {effects.map(({ instanceId, definition, bypassed, params }, index) => (
        <div key={instanceId} className="border-t border-chrome-border py-2">
          <div className="flex items-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              title="启用效果"
              aria-label="启用效果"
              aria-pressed={!bypassed}
              onClick={() => rack.toggleBypass(instanceId)}
            >
              <Power className={bypassed ? "text-muted-foreground" : "text-beam"} />
            </Button>
            <strong className="mr-auto truncate">
              {effectNames[definition.id] ?? definition.name}
            </strong>
            <Button
              size="icon"
              variant="ghost"
              title="上移"
              aria-label="上移"
              disabled={!index}
              onClick={() => rack.reorderEffects(index, index - 1)}
            >
              <ArrowUp />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              title="下移"
              aria-label="下移"
              disabled={index === effects.length - 1}
              onClick={() => rack.reorderEffects(index, index + 1)}
            >
              <ArrowDown />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              title="移除效果"
              aria-label="移除效果"
              onClick={() => rack.removeEffect(instanceId)}
            >
              <X />
            </Button>
          </div>
          <fieldset
            disabled={bypassed}
            className="grid min-w-0 gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-1 disabled:opacity-50"
          >
            {definition.parameters.map((param) => {
              const value = params[param.name] ?? param.default;
              const update = (next: typeof value) =>
                rack.updateParameter(instanceId, param.name, next);
              return (
                <label key={param.name} className="grid min-w-0 gap-1 text-xs">
                  <span className="flex justify-between gap-1">
                    {labels[param.name] ?? param.label}
                    {param.type === "number" && (
                      <span>
                        {Number(Number(value).toFixed(3))} {param.unit}
                      </span>
                    )}
                  </span>
                  {param.type === "boolean" ? (
                    <input
                      type="checkbox"
                      checked={Boolean(value)}
                      onChange={(event) => update(event.target.checked)}
                    />
                  ) : param.type === "select" ? (
                    <select
                      className="bg-background"
                      value={String(value)}
                      onChange={(event) =>
                        update(
                          param.options?.find(
                            (option) => String(option.value) === event.target.value,
                          )?.value ?? event.target.value,
                        )
                      }
                    >
                      {param.options?.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="range"
                      className="w-full accent-beam"
                      min={param.min}
                      max={param.max}
                      step={param.step ?? "any"}
                      value={Number(value)}
                      onChange={(event) => update(event.target.valueAsNumber)}
                    />
                  )}
                </label>
              );
            })}
          </fieldset>
        </div>
      ))}
    </section>
  );
}

function Automation({ id }: { id: string }) {
  const arrangement = useArrangement();
  const tracks = useArrangementTracks(arrangement);
  const track = tracks.find((item) => item.id === id);
  const [chosen, setChosen] = useState("");
  const [time, setTime] = useState(0);
  const [gain, setGain] = useState(0);
  const clip = track?.clips.find((item) => item.id === chosen) ?? track?.clips[0];
  if (!clip || !("audioBuffer" in clip) || !clip.audioBuffer) return null;
  const audio = clip.audioBuffer;
  const { points } = envelope(audio);
  const duration = audio.duration;
  function update(next: Point[]) {
    const audioBuffer = applyEnvelope(audio, next);
    arrangement.updateTrack(id, (previous) => ({
      ...previous,
      clips: previous.clips.map((item) => (item.id === clip?.id ? { ...item, audioBuffer } : item)),
    }));
  }
  return (
    <details className="border-y border-chrome-border py-2">
      <summary className="cursor-pointer">源音量自动化 · {points.length} 个关键帧</summary>
      <div className="flex flex-wrap items-center gap-2 py-2 text-xs">
        <select
          aria-label="自动化片段"
          className="max-w-full bg-muted p-2"
          value={clip.id}
          onChange={(event) => {
            setChosen(event.target.value);
            setTime(0);
          }}
        >
          {track?.clips.map((item, index) => (
            <option key={item.id} value={item.id}>
              {index + 1} · {item.name}
            </option>
          ))}
        </select>
        <label>
          源时间{" "}
          <input
            className="w-20 bg-muted p-2"
            type="number"
            min={0}
            max={duration}
            step="0.001"
            value={time}
            onChange={(event) =>
              setTime(Math.min(duration, Math.max(0, event.target.valueAsNumber || 0)))
            }
          />{" "}
          秒
        </label>
        <label>
          增益{" "}
          <input
            className="w-16 bg-muted p-2"
            type="number"
            min={-60}
            max={12}
            step="0.5"
            value={gain}
            onChange={(event) =>
              setGain(Math.max(-60, Math.min(12, event.target.valueAsNumber || 0)))
            }
          />{" "}
          dB
        </label>
        <Button
          size="sm"
          onClick={() =>
            update(
              [...points.filter((point) => point.time !== time), { time, db: gain }].sort(
                (first, second) => first.time - second.time,
              ),
            )
          }
        >
          写入关键帧
        </Button>
      </div>
      <svg
        role="img"
        aria-label="源音量曲线"
        className="h-20 w-full bg-muted"
        viewBox="0 0 600 72"
        preserveAspectRatio="none"
      >
        <polyline
          className="stroke-beam"
          fill="none"
          strokeWidth={2}
          points={`0,${12 - (points[0]?.db ?? 0)} ${points.map((point) => `${(600 * point.time) / duration},${12 - point.db}`).join(" ")} 600,${12 - (points.at(-1)?.db ?? 0)}`}
        />
      </svg>
      <div className="flex flex-wrap gap-2">
        {points.map((point) => (
          <Button
            key={point.time}
            variant="ghost"
            size="sm"
            title="删除关键帧"
            onClick={() => update(points.filter((item) => item !== point))}
          >
            {point.time.toFixed(3)} s · {point.db} dB
            <X />
          </Button>
        ))}
      </div>
    </details>
  );
}

function Console({ select }: { select: (id: string) => void }) {
  const arrangement = useArrangement();
  const { tracks } = useTimeline();
  const { trackStates } = useMixer();
  const controls = useEditorControls();
  if (!tracks.length) return null;
  return (
    <details className="min-w-0 border-y border-chrome-border py-3">
      <summary className="cursor-pointer font-semibold">混音台 · {tracks.length} 通道</summary>
      <div className="flex min-w-0 divide-x divide-chrome-border overflow-x-auto py-3">
        {tracks.map(({ id, name }, index) => {
          const state = trackStates[index];
          if (!state) return null;
          return (
            <section key={id} className="grid w-44 shrink-0 gap-2 px-3 text-xs">
              <button
                title={name}
                className="truncate text-left font-medium hover:text-beam"
                onClick={() => select(id)}
              >
                {index + 1} · {name}
              </button>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant={state.muted ? "default" : "outline"}
                  aria-pressed={state.muted}
                  onClick={() => controls.setTrackMute(id, !state.muted)}
                >
                  静音
                </Button>
                <Button
                  size="sm"
                  variant={state.soloed ? "default" : "outline"}
                  aria-pressed={state.soloed}
                  onClick={() => controls.setTrackSolo(id, !state.soloed)}
                >
                  独奏
                </Button>
              </div>
              <label>
                音量 · {state.volume ? (20 * Math.log10(state.volume)).toFixed(1) : "-∞"} dB
                <input
                  type="range"
                  className="w-full accent-beam"
                  min={0}
                  max={2}
                  step={0.01}
                  value={state.volume}
                  onChange={(event) => controls.setTrackVolume(id, event.target.valueAsNumber)}
                />
              </label>
              <label>
                声像 · {Math.round(state.pan * 100)}
                <input
                  type="range"
                  className="w-full accent-foreground"
                  min={-1}
                  max={1}
                  step={0.01}
                  value={state.pan}
                  onChange={(event) => controls.setTrackPan(id, event.target.valueAsNumber)}
                />
              </label>
              <div className="flex justify-between">
                <Button size="sm" variant="ghost" onClick={() => select(id)}>
                  效果链
                </Button>
                <Button
                  size="icon"
                  title="移除音轨"
                  aria-label={`移除 ${name}`}
                  variant="ghost"
                  onClick={() => {
                    if (window.confirm(`移除音轨「${name}」？`)) arrangement.removeTrack(id);
                  }}
                >
                  <X />
                </Button>
              </div>
            </section>
          );
        })}
      </div>
    </details>
  );
}

function Transport({ rack, strips }: { rack: Rack; strips: TracksRack }) {
  const { play, pause, stop } = usePlaybackControls();
  const { isPlaying } = useIsPlaying();
  const { canZoomIn, canZoomOut } = useZoom();
  const { isLoopEnabled } = useLoop();
  const controls = useEditorControls();
  const { duration } = useTimeline();
  const { splitClipAtPlayhead } = useClipSplitting();
  const arrangement = useArrangement();
  const { canUndo, canRedo } = useUndoRedo();
  return (
    <>
      <div className="flex flex-wrap items-center gap-1 border-y border-chrome-border bg-muted/40 px-2 py-1.5">
        <Button
          size="icon"
          disabled={!duration}
          title={isPlaying ? "暂停" : "播放"}
          aria-label={isPlaying ? "暂停" : "播放"}
          onClick={() => (isPlaying ? pause() : void play().catch(() => {}))}
        >
          {isPlaying ? <Pause /> : <Play />}
        </Button>
        <Button size="icon" variant="ghost" title="停止" aria-label="停止" onClick={stop}>
          <Square />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          title="循环播放"
          aria-label="循环播放"
          aria-pressed={isLoopEnabled}
          className="aria-pressed:bg-beam/15 aria-pressed:text-beam"
          onClick={() => controls.setLoopEnabled(!isLoopEnabled)}
        >
          <Repeat />
        </Button>
        <div className="mx-2 font-mono text-sm text-beam [&_*]:text-inherit!">
          <AudioPosition />
        </div>
        <Button
          size="icon"
          variant="ghost"
          title="缩小时间线"
          aria-label="缩小时间线"
          disabled={!canZoomOut}
          onClick={() => controls.zoomOut()}
        >
          <ZoomOut />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          title="放大时间线"
          aria-label="放大时间线"
          disabled={!canZoomIn}
          onClick={() => controls.zoomIn()}
        >
          <ZoomIn />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          disabled={!duration}
          title="分割片段"
          aria-label="分割片段"
          onClick={() => splitClipAtPlayhead()}
        >
          <Scissors />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          title="撤销轨道编辑"
          aria-label="撤销轨道编辑"
          disabled={!canUndo}
          onClick={() => arrangement.undo()}
        >
          <Undo2 />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          title="重做轨道编辑"
          aria-label="重做轨道编辑"
          disabled={!canRedo}
          onClick={() => arrangement.redo()}
        >
          <Redo2 />
        </Button>
        <Output
          effects={rack.createOfflineEffectsFunction()}
          strip={strips.createOfflineTrackEffectsFunction}
        />
      </div>
    </>
  );
}

type Props = {
  owner?: string;
  projectId?: string;
  onOpened?: () => void;
  incoming?: { name: string; source: string };
  consumed?: () => void;
};
type Store = Awaited<ReturnType<typeof projects>>;
function createQueue() {
  let pending = Promise.resolve();
  return {
    wait: () => pending,
    submit(write: () => Promise<void>) {
      const result = pending.then(write);
      pending = result.catch(() => {});
      return result;
    },
  };
}
export default function Multitrack(props: Props) {
  const [session, setSession] = useState<{ store: Store; project?: Project; key: number }>();
  const [failure, setFailure] = useState(false);
  const owner = props.owner;
  const [projectId] = useState(props.projectId);
  const opened = useEffectEvent(() => props.onOpened?.());
  const [writes] = useState(createQueue);
  useEffect(() => {
    if (!owner) return;
    let cancelled = false;
    let database: Store | undefined;
    void projects(owner)
      .then(async (store) => {
        database = store;
        if (cancelled) {
          store.close();
          return;
        }
        const entries = await store.list();
        const current = projectId ?? localStorage.getItem(`${owner}:active-project`);
        const latest =
          projectId === "new"
            ? undefined
            : (entries.find((entry) => entry.id === current) ?? entries[0]);
        const project = latest ? await store.read(latest.id) : undefined;
        if (!cancelled) {
          setSession({ store, project, key: 1 });
          if (projectId) opened();
        }
      })
      .catch(() => setFailure(true));
    return () => {
      cancelled = true;
      queueMicrotask(() => void writes.wait().finally(() => database?.close()));
    };
  }, [owner, writes, projectId]);
  if (owner && !session)
    return (
      <p role="status">
        {failure ? "本机工程读取失败，请检查浏览器存储权限后刷新" : "正在打开本机工程…"}
      </p>
    );
  return (
    <Workspace
      key={session?.key}
      {...props}
      store={session?.store}
      writes={writes}
      initial={session?.project}
      open={(project) => {
        if (session) setSession({ ...session, project, key: session.key + 1 });
      }}
    />
  );
}

function Workspace({
  store,
  owner,
  writes: queue,
  initial,
  open,
  incoming,
  consumed,
}: Props & {
  writes: ReturnType<typeof createQueue>;
  store?: Store;
  initial?: Project;
  open: (project?: Project) => void;
}) {
  const arrangement = useCreateArrangement();
  const [theme, setTheme] = useState(timelineTheme);
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(timelineTheme()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });
    return () => observer.disconnect();
  }, []);
  const tracks = useArrangementTracks(arrangement);
  const rack = useDynamicEffects(1024);
  const strips = useTrackDynamicEffects();
  const adapter = useToneAdapter({
    effects: rack.masterEffects,
    trackEffects: strips.getTrackEffectsFunction,
  });
  const [selected, setSelected] = useState("");
  const [destination, setDestination] = useState("");
  const target = tracks.find((track) => track.id === selected);
  const [picker, setPicker] = useState(false);
  const [loading, setLoading] = useState(false);
  const [snap, setSnap] = useState(initial?.data.snap ?? false);
  const [error, setError] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const sources = useRef(new Map<AudioBuffer, Blob>());
  const [id] = useState(() => initial?.id ?? crypto.randomUUID());
  const [name, setName] = useState(initial?.name ?? "未命名工程");
  const [catalog, setCatalog] = useState<Awaited<ReturnType<Store["list"]>>>([]);
  const [versions, setVersions] = useState(initial?.history ?? []);
  const [status, setStatus] = useState(initial ? "已恢复" : "本机工程");
  const [ready, setReady] = useState(!initial);
  useEffect(() => {
    if (owner && ready) localStorage.setItem(`${owner}:active-project`, id);
  }, [owner, id, ready]);
  const revision = useRef(initial?.updated);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const imported = useRef(false);
  function capture() {
    return snapshot(
      arrangement.getTracks(),
      arrangement.getMixer(),
      sources.current,
      (trackId) =>
        chain(rack, strips, trackId)
          .effects.getSnapshot()
          .map(({ effectId, params, bypassed }) => ({ effectId, params: { ...params }, bypassed })),
      snap,
    );
  }
  function save(checkpoint = false) {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (!store || !ready) return Promise.resolve();
    let data;
    try {
      data = capture();
    } catch (reason) {
      setStatus("音源缺失，未保存");
      return Promise.reject(reason);
    }
    const pending = queue.submit(async () => {
      const saved = await store.save(
        id,
        name.trim() || "未命名工程",
        data,
        checkpoint,
        revision.current,
      );
      revision.current = saved.updated;
      setVersions(saved.history);
      if (timer.current === undefined) setStatus("已保存到本机");
      setCatalog(await store.list());
    });
    void pending.catch(() => setStatus("保存失败，请检查空间或另存副本"));
    return pending;
  }
  function dirty() {
    if (!store || !ready) return;
    setStatus("待保存");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void latest.current.save().catch(() => {}), 300);
  }
  const hooks = useRef({ rack, strips, arrangement, initial, store });
  useEffect(() => {
    let cancelled = false;
    const state = hooks.current;
    async function start() {
      if (!state.store) return;
      const list = await state.store.list();
      if (cancelled) return;
      setCatalog(list);
      if (!state.initial) return;
      const data = state.initial.data;
      const decoder = new OfflineAudioContext(2, 1, 44100);
      const restored = await restoreTracks(data, (blob) => decodeSource(blob, decoder));
      if (cancelled) return;
      sources.current = restored.sources;
      state.arrangement.setTracks(restored.tracks);
      await applyEffects(state.rack, data.master);
      for (const track of data.tracks)
        await applyEffects(chain(state.rack, state.strips, track.id), track.fx);
      if (!cancelled) setReady(true);
    }
    void start().catch(() => {
      if (!cancelled) setError("工程恢复失败，原版本已保留");
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const latest = useRef({ dirty, save, status });
  useEffect(() => {
    latest.current = { dirty, save, status };
  });
  useEffect(() => {
    if (!ready || !store) return;
    const notify = () => latest.current.dirty();
    const unsubscribe = [
      arrangement.subscribe(notify),
      rack.effects.subscribe(notify),
      ...tracks.map((track) => strips.getTrackEffects(track.id).subscribe(notify)),
    ];
    return () => unsubscribe.forEach((off) => off());
  }, [ready, store, arrangement, rack.effects, tracks, strips]);
  useEffect(() => {
    function flush() {
      if (timer.current !== undefined) void latest.current.save().catch(() => {});
    }
    window.addEventListener("pagehide", flush);
    function warn(event: BeforeUnloadEvent) {
      const { status } = latest.current;
      if (
        timer.current !== undefined ||
        status.startsWith("保存失败") ||
        status.includes("未保存") ||
        status === "待保存"
      ) {
        event.preventDefault();
        event.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);
  const addIncoming = useEffectEvent(load);
  useEffect(() => {
    if (ready && incoming && !imported.current) {
      imported.current = true;
      consumed?.();
      void addIncoming([incoming]);
    }
  }, [ready, incoming, consumed]);
  async function change(action: string) {
    if (!store || loading) return;
    setLoading(true);
    try {
      if (action === "delete") {
        if (!window.confirm(`删除本机工程「${name}」及其历史版本？`)) return;
        clearTimeout(timer.current);
        timer.current = undefined;
        await queue.wait();
        await store.remove(id, revision.current);
        open();
        return;
      }
      if (action === "copy" || action === "template") {
        if (timer.current !== undefined) await save().catch(() => {});
        await queue.wait();
        const data = capture();
        if (action === "template") data.tracks.forEach((track) => (track.clips = []));
        const copy = await store.save(
          crypto.randomUUID(),
          `${name} ${action === "copy" ? "副本" : "模板"}`,
          data,
          true,
        );
        open(copy);
        return;
      }
      if (ready && (revision.current || tracks.length || action === "save"))
        await save(action === "save" || action.startsWith("version:"));
      if (action === "save") return;
      if (action === "new") {
        open();
        return;
      }
      if (action.startsWith("version:")) {
        const version = versions[Number(action.slice(8))];
        open(await store.save(id, name, version.data, false, revision.current));
        return;
      }
      open(await store.read(action));
    } catch {
      setError("操作失败，当前工程已保留，请检查存储空间或另存副本");
    } finally {
      setLoading(false);
    }
  }
  async function load(items: { name: string; source: File | string }[]) {
    setLoading(true);
    setError("");
    const failed: string[] = [];
    try {
      const decoder = new OfflineAudioContext(2, 1, 44100);
      for (const { name, source } of items) {
        try {
          const blob =
            typeof source === "string"
              ? await fetch(source).then((response) => {
                  if (!response.ok) throw new Error();
                  return response.blob();
                })
              : source;
          if (blob.size > 32 * 1024 * 1024) throw new Error();
          const audioBuffer = await decodeSource(blob, decoder);
          if (audioBuffer.duration > 300 || audioBuffer.numberOfChannels > 2) throw new Error();
          const existing = arrangement.getTracks().find((item) => item.id === destination);
          const start =
            existing?.clips.reduce(
              (last, item) => Math.max(last, (item.start ?? 0) + (item.duration ?? 0)),
              0,
            ) ?? 0;
          const clip = createClipFromSeconds({ audioBuffer, name, start });
          sources.current.set(audioBuffer, blob);
          if (existing) arrangement.addClip(existing.id, clip);
          else arrangement.addTrack(createTrack({ name, clips: [clip] }));
        } catch {
          failed.push(name);
        }
      }
      if (failed.length)
        setError(`无法导入：${failed.join("、")}。请选择 32 MB、5 分钟以内的单声道或立体声音频。`);
    } catch {
      setError("当前浏览器无法初始化音频解码器");
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="text-sm tabular-nums [&_select]:cursor-pointer [&_select]:text-foreground">
      {store && (
        <div className="grid grid-cols-[1fr_auto] items-center gap-2 border-b border-chrome-border px-3 py-2 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
          <input
            className="min-w-0 w-full rounded bg-transparent px-1 py-1.5 font-semibold hover:bg-muted focus:bg-muted"
            aria-label="工程名称"
            disabled={!ready || loading}
            value={name}
            maxLength={80}
            onChange={(event) => {
              setName(event.target.value);
              dirty();
            }}
          />
          <span role="status" className="text-xs text-muted-foreground">
            {ready ? status : "恢复中"}
          </span>
          <select
            className="min-w-0 max-w-48 rounded-md bg-muted p-2"
            disabled={loading}
            aria-label="本机工程"
            value=""
            onChange={(event) => void change(event.target.value)}
          >
            <option disabled value="">
              本机工程
            </option>
            <option value="new">新建工程</option>
            {ready && (
              <>
                <option value="copy">另存副本</option>
                <option value="template">保存为空轨模板</option>
              </>
            )}
            {catalog
              .filter((item) => item.id !== id)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            {versions.map((version, index) => (
              <option key={version.updated} value={`version:${index}`}>
                恢复 {new Date(version.updated).toLocaleString()}
              </option>
            ))}
            <option value="delete">删除工程</option>
          </select>
          <Button
            variant="outline"
            disabled={!ready || loading}
            onClick={() => void change("save")}
          >
            保存版本
          </Button>
        </div>
      )}
      {!ready && error && <p role="alert">{error}</p>}
      <fieldset disabled={!ready || loading} className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2">
          <span className="mr-auto text-muted-foreground">{tracks.length} 条音轨</span>
          <input
            ref={file}
            type="file"
            hidden
            multiple
            accept="audio/*"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              if (files.length) void load(files.map((source) => ({ name: source.name, source })));
            }}
          />
          <select
            aria-label="导入目标"
            className="max-w-40 rounded-md bg-muted p-2"
            value={tracks.some((track) => track.id === destination) ? destination : ""}
            onChange={(event) => setDestination(event.target.value)}
          >
            <option value="">新建音轨</option>
            {tracks.map((track) => (
              <option key={track.id} value={track.id}>
                追加到 {track.name}
              </option>
            ))}
          </select>
          <Recorder add={(source) => void load([{ source, name: source.name }])} />
          <Button disabled={loading} onClick={() => file.current?.click()}>
            <Plus />
            {loading ? "解码中…" : "添加音轨"}
          </Button>
          <Button disabled={loading} variant="outline" onClick={() => setPicker(true)}>
            <FolderOpen />
            资产库
          </Button>
          <AssetPickerDialog
            open={picker}
            onOpenChange={setPicker}
            kind="audio"
            limit={8}
            onConfirm={(items) =>
              void load(
                items.map((item) => ({ name: item.fileName || "音频素材", source: item.url })),
              )
            }
          />
        </div>
        {error && (
          <p role="alert" className="break-words text-destructive">
            {error}
          </p>
        )}
        <WebAudioProvider
          theme={theme}
          arrangement={arrangement}
          createAdapter={adapter}
          sampleRate={44100}
          automaticScroll
          onError={() => setError("多轨引擎加载失败，请刷新重试")}
          onPlayRefused={() => setError("播放失败，请检查浏览器音频权限")}
        >
          <div className="min-w-0">
            <Transport rack={rack} strips={strips} />
            <div className="grid min-w-0 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_23rem]">
              <div className="flex min-w-0 flex-col lg:h-[calc(100dvh-13rem)]">
                <div className="flex h-9 items-center justify-between px-4">
                  <h2 className="flex items-center gap-2 font-semibold">
                    <AudioLines className="size-4 text-beam" />
                    时间线
                  </h2>
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={snap}
                      onChange={(event) => {
                        setSnap(event.target.checked);
                        dirty();
                      }}
                    />
                    智能吸附
                  </label>
                </div>
                <div className="min-h-0 min-w-0 flex-1 overflow-auto bg-muted/25 [background-image:linear-gradient(to_right,var(--chrome-border)_1px,transparent_1px)] [background-size:48px_100%] max-lg:max-h-[50dvh]">
                  <div className="min-w-0">
                    <ClipInteractionProvider touchOptimized snap={snap ? "smart" : "off"}>
                      <Timeline />
                    </ClipInteractionProvider>
                  </div>
                  {!tracks.length && (
                    <button
                      className="flex w-full items-center justify-center gap-2 border-y border-dashed border-chrome-border bg-background/60 py-12 font-medium text-foreground hover:bg-muted"
                      disabled={loading}
                      onClick={() => file.current?.click()}
                    >
                      <Plus className="size-5 text-beam" />
                      添加第一条音轨
                    </button>
                  )}
                </div>
                <div className="max-h-[35dvh] overflow-auto px-3">
                  <Console select={setSelected} />
                </div>
              </div>
              <aside className="min-w-0 space-y-5 border-chrome-border bg-chrome p-4 max-lg:border-t lg:h-[calc(100dvh-13rem)] lg:overflow-y-auto lg:border-l">
                <div className="min-w-0 space-y-3">
                  <select
                    className="max-w-full rounded bg-muted p-2"
                    aria-label="效果器通道"
                    value={target?.id ?? ""}
                    onChange={(event) => setSelected(event.target.value)}
                  >
                    <option value="">主输出</option>
                    {tracks.map((track) => (
                      <option key={track.id} value={track.id}>
                        {track.name}
                      </option>
                    ))}
                  </select>
                  {target && <Automation key={target.id} id={target.id} />}
                  <EffectsRack
                    owner={owner}
                    key={target?.id ?? "master"}
                    rack={chain(rack, strips, target?.id ?? "")}
                    track={target?.name ?? ""}
                  />
                </div>
                <section className="min-w-0 space-y-2">
                  <h2 className="font-semibold">实时频谱</h2>
                  <Spectrum rack={rack} />
                </section>
              </aside>
            </div>
          </div>
        </WebAudioProvider>
      </fieldset>
      <a
        className="block px-4 py-1 text-xs text-muted-foreground hover:underline"
        href="/sound-licenses.txt"
        target="_blank"
        rel="noreferrer"
      >
        Waveform Playlist · Tone.js · 开源许可
      </a>
    </div>
  );
}
