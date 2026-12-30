import { useEffect, useState, useRef } from "react";
import { useSelection } from "@waveform-playlist/browser";
import { addRecordingWorkletModule } from "@waveform-playlist/worklets";
import { useMixer, useTimeline } from "@waveform-playlist/browser/web-audio";
import {
  useExportWav,
  type OfflineEffectsFunction,
  type OfflineTrackEffectsFunction,
} from "@waveform-playlist/browser/tone";
import { Download, Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { SaveAsset } from "@/pages/game/library";
import { availableFormats, compress, encodePcm, master } from "./master";

export function Recorder({ add }: { add: (file: File) => void }) {
  const recording = useRef<{ stop: () => void; close: () => void } | null>(null);
  const [state, setState] = useState<"idle" | "asking" | "live">("idle");
  const [error, setError] = useState("");
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      recording.current?.close();
    };
  }, []);
  async function record() {
    if (recording.current) {
      recording.current.stop();
      return;
    }
    setState("asking");
    setError("");
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    try {
      context = new AudioContext({ sampleRate: 44100 });
      await context.resume();
      const engine = context;
      await addRecordingWorkletModule((url) => engine.audioWorklet.addModule(url));
      if (!active.current) {
        await engine.close();
        return;
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) {
        stream.getTracks().forEach((track) => track.stop());
        await engine.close();
        return;
      }
      const recorder = new AudioWorkletNode(engine, "recording-processor", {
        channelCount: 1,
        channelCountMode: "explicit",
      });
      engine.createMediaStreamSource(stream).connect(recorder).connect(engine.destination);
      const chunks: Float32Array[] = [];
      let length = 0;
      const stop = () => recorder.port.postMessage({ command: "stop" });
      const limit = setTimeout(stop, 299000);
      function close() {
        clearTimeout(limit);
        recorder.port.close();
        recorder.disconnect();
        void engine.close();
        stream?.getTracks().forEach((track) => track.stop());
        recording.current = null;
      }
      recorder.port.onmessage = ({
        data,
      }: {
        data: { channels: Float32Array[]; done?: boolean };
      }) => {
        const samples = data.channels[0];
        if (samples?.length) {
          chunks.push(samples);
          length += samples.length;
        }
        if (!data.done) return;
        close();
        if (!active.current) return;
        setState("idle");
        if (!length) {
          setError("录音为空");
          return;
        }
        const mono = new Float32Array(length);
        let offset = 0;
        for (const chunk of chunks) {
          mono.set(chunk, offset);
          offset += chunk.length;
        }
        add(
          new File(
            [encodePcm([mono], engine.sampleRate, 16)],
            `录音 ${new Date().toLocaleTimeString()}.wav`,
            { type: "audio/wav" },
          ),
        );
      };
      recorder.port.postMessage({ command: "start", channelCount: 1 });
      recording.current = { stop, close };
      setState("live");
    } catch {
      void context?.close();
      stream?.getTracks().forEach((track) => track.stop());
      setState("idle");
      setError("录音不可用，请检查麦克风和浏览器权限");
    }
  }
  return (
    <>
      <Button
        variant={state === "live" ? "destructive" : "outline"}
        disabled={state === "asking"}
        onClick={() => void record()}
      >
        {state === "live" ? (
          <>
            <Square />
            停止录音
          </>
        ) : (
          <>
            <Mic />
            录音
          </>
        )}
      </Button>
      {error && (
        <span role="alert" className="text-destructive">
          {error}
        </span>
      )}
    </>
  );
}

const format = (number: number) => (Number.isFinite(number) ? number.toFixed(1) : "--");
export function Output({
  effects,
  strip,
}: {
  effects: OfflineEffectsFunction;
  strip: (id: string) => OfflineTrackEffectsFunction;
}) {
  const { tracks, isReady } = useTimeline();
  const { trackStates } = useMixer();
  const { selectionStart, selectionEnd } = useSelection();
  const { exportWav } = useExportWav();
  const [channel, setChannel] = useState("");
  const [rate, setRate] = useState(44100);
  const [codec, setCodec] = useState("16");
  const [target, setTarget] = useState(0);
  const [selected, setSelected] = useState(false);
  const [smooth, setSmooth] = useState(false);
  const [task, setTask] = useState<AbortController>();
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ url: string; name: string; peak: number; lufs: number }>();
  const current = tracks.find((track) => track.id === channel);
  const [codecs, setCodecs] = useState<Awaited<ReturnType<typeof availableFormats>>>([]);
  useEffect(() => {
    let active = true;
    void availableFormats(rate)
      .then((items) => {
        if (active) setCodecs(items);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [rate]);
  const compressed = codecs.find((item) => item === codec);
  const validRange = selectionEnd > selectionStart;
  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url);
    },
    [result],
  );
  useEffect(() => () => task?.abort(), [task]);
  async function render() {
    const job = new AbortController();
    setTask(job);
    setError("");
    setResult(undefined);
    try {
      if (!compressed && !["16", "24", "32"].includes(codec)) throw new Error("请重新选择格式");
      const { audioBuffer } = await exportWav(tracks, trackStates, {
        autoDownload: false,
        trackId: current?.id,
        bitDepth: 32,
        effectsFunction: effects,
        createOfflineTrackEffects: strip,
      });
      job.signal.throwIfAborted();
      const { audio, channels, peak, lufs } = await master(
        audioBuffer,
        selected ? selectionStart : 0,
        selected ? Math.min(selectionEnd, audioBuffer.duration) : audioBuffer.duration,
        rate,
        target,
        smooth ? 0.005 : 0,
      );
      job.signal.throwIfAborted();
      const blob = compressed
        ? await compress(audio, compressed, job.signal)
        : new Blob([encodePcm(channels, rate, Number(codec) as 16 | 24 | 32)], {
            type: "audio/wav",
          });
      job.signal.throwIfAborted();
      const extension = compressed ?? "wav";
      const name = `${current?.name ?? "OmwAI"}-mix.${extension}`.replace(/[\\/:*?"<>|]/g, "_");
      setResult({ name, url: URL.createObjectURL(blob), peak, lufs });
    } catch (reason) {
      if (!job.signal.aborted)
        setError(reason instanceof Error ? `渲染失败：${reason.message}` : "渲染失败");
    } finally {
      setTask(undefined);
    }
  }
  return (
    <Dialog>
      <DialogTrigger render={<Button className="ml-auto" size="sm" />}>
        <Download />
        导出音频
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogTitle>导出音频</DialogTitle>
        <section className="space-y-4">
          <fieldset
            disabled={!!task}
            className="flex min-w-0 flex-wrap items-center gap-3 text-xs [&_select]:max-w-full [&_select]:rounded-md [&_select]:bg-muted [&_select]:p-2"
          >
            <select
              aria-label="导出通道"
              value={current?.id ?? ""}
              onChange={(event) => setChannel(event.target.value)}
            >
              <option value="">全部混音</option>
              {tracks.map((track) => (
                <option key={track.id} value={track.id}>
                  {track.name}
                </option>
              ))}
            </select>
            <select
              aria-label="导出格式"
              value={codec}
              onChange={(event) => setCodec(event.target.value)}
            >
              <option value="16">WAV 16 bit</option>
              <option value="24">WAV 24 bit</option>
              <option value="32">WAV Float 32</option>
              {codecs.map((type) => (
                <option key={type} value={type}>
                  {type.toUpperCase()}
                </option>
              ))}
            </select>
            <select
              aria-label="渲染采样率"
              value={rate}
              onChange={(event) => {
                setRate(Number(event.target.value));
                if (compressed) setCodec("16");
              }}
            >
              {[44100, 48000, 96000].map((value) => (
                <option key={value} value={value}>
                  {value / 1000} kHz
                </option>
              ))}
            </select>
            <select
              aria-label="标准化响度"
              value={target}
              onChange={(event) => setTarget(Number(event.target.value))}
            >
              <option value={0}>原响度</option>
              {[-14, -16, -23].map((value) => (
                <option key={value} value={value}>
                  {value} LUFS
                </option>
              ))}
            </select>
            <label>
              <input
                type="checkbox"
                checked={selected}
                onChange={(event) => setSelected(event.target.checked)}
              />{" "}
              仅选区
            </label>
            <label>
              <input
                type="checkbox"
                checked={smooth}
                onChange={(event) => setSmooth(event.target.checked)}
              />{" "}
              首尾淡化 5 ms
            </label>
            <Button
              disabled={
                !(current ? current.clips.length : tracks.some((track) => track.clips.length)) ||
                !isReady ||
                (selected && !validRange)
              }
              className="ml-auto"
              onClick={() => void render()}
            >
              {task ? "渲染中…" : compressed ? "渲染压缩音频" : "导出混音 WAV"}
            </Button>
          </fieldset>
          {compressed && (
            <p className="text-xs text-muted-foreground">
              压缩格式可能无法在当前浏览器回放。响度和峰值按编码前的音频计算。
            </p>
          )}
          {task && (
            <Button variant="ghost" onClick={() => task.abort()}>
              取消导出
            </Button>
          )}
          {selected && !validRange && <p role="status">请先选择时间范围</p>}
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {result && (
            <div className="flex flex-wrap items-center gap-3">
              <span className={result.peak > 0 ? "text-destructive" : "text-muted-foreground"}>
                上次渲染 · {format(result.lufs)} LUFS · {format(result.peak)} dBTP{" "}
                {result.peak > 0 && "峰值过载"}
              </span>
              <a
                className="ml-auto flex items-center gap-2"
                href={result.url}
                download={result.name}
              >
                <Download className="size-4" />
                下载
              </a>
              {result.name.endsWith(".wav") && (
                <SaveAsset key={result.url} source={result.url} name={result.name} />
              )}
            </div>
          )}
        </section>
      </DialogContent>
    </Dialog>
  );
}
