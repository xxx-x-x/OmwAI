import { useEffect, useRef, useState } from "react";
import { Download, FolderOpen, Scissors, Upload } from "lucide-react";
import { AssetPickerDialog } from "@/components/assets/asset-picker-dialog";
import { Button } from "@/components/ui/button";
import { SaveAsset } from "@/pages/game/library";
import { trimWav } from "./trim";

function waveform(data: Float32Array) {
  const bars = 140;
  return Array.from({ length: bars }, (_, index) => {
    let peak = 0;
    for (
      let sample = Math.floor((index * data.length) / bars);
      sample < ((index + 1) * data.length) / bars;
      sample++
    )
      peak = Math.max(peak, Math.abs(data[sample]));
    const height = Math.max(1, Math.min(47, peak * 47));
    return `M${index * 3 + 1} ${48 - height}v${height * 2}`;
  }).join(" ");
}

export function Trimmer() {
  const file = useRef<HTMLInputElement>(null);
  const [picker, setPicker] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [source, setSource] = useState<{ name: string; audio: AudioBuffer; path: string }>();
  const [range, setRange] = useState([0, 0, 0, 0]);
  const [url, setUrl] = useState("");
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  async function load(name: string, input: File | string) {
    setLoading(true);
    setError("");
    try {
      const blob =
        typeof input === "string"
          ? await fetch(input).then((response) => {
              if (!response.ok) throw new Error();
              return response.blob();
            })
          : input;
      if (blob.size > 32 * 1024 * 1024) {
        setError("请选择不超过 32 MB 的音频");
        return;
      }
      const audio = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(
        await blob.arrayBuffer(),
      );
      if (audio.numberOfChannels > 2 || audio.duration > 300) {
        setError("仅支持 5 分钟以内的单声道或立体声音频");
        return;
      }
      setSource({ name, audio, path: waveform(audio.getChannelData(0)) });
      setRange([0, audio.duration, 0, 0]);
      setUrl("");
    } catch {
      setError("音频读取失败，请检查文件格式或素材权限");
    } finally {
      setLoading(false);
    }
  }
  const [start, end, fadeIn, fadeOut] = range;
  function render() {
    if (!source) return;
    try {
      const { audio } = source;
      const data = trimWav(
        Array.from({ length: audio.numberOfChannels }, (_, index) => audio.getChannelData(index)),
        audio.sampleRate,
        start,
        end,
        fadeIn,
        fadeOut,
      );
      setUrl(URL.createObjectURL(new Blob([data], { type: "audio/wav" })));
      setError("");
    } catch {
      setError("裁剪范围无效，请调整起止位置");
    }
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <input
          type="file"
          hidden
          ref={file}
          accept="audio/*"
          onChange={(event) => {
            const selected = event.target.files?.[0];
            if (selected) void load(selected.name, selected);
            event.target.value = "";
          }}
        />
        <Button variant="outline" disabled={loading} onClick={() => file.current?.click()}>
          <Upload />
          本地音频
        </Button>
        <Button variant="outline" disabled={loading} onClick={() => setPicker(true)}>
          <FolderOpen />
          资产库
        </Button>
        <AssetPickerDialog
          open={picker}
          onOpenChange={setPicker}
          kind="audio"
          limit={1}
          onConfirm={(items) => {
            const asset = items[0];
            if (asset) void load(asset.fileName || "音频素材", asset.url);
          }}
        />
      </div>
      {loading && <p role="status">正在解码…</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {source && !loading && (
        <>
          <h3 className="truncate text-sm font-medium">{source.name}</h3>
          <svg
            viewBox="0 0 420 96"
            className="w-full rounded-lg bg-muted"
            aria-label="音频波形"
            role="img"
          >
            <rect
              x={(start / source.audio.duration) * 420}
              width={(Math.max(0, end - start) / source.audio.duration) * 420}
              height="96"
              className="fill-foreground/10"
            />
            <path d={source.path} className="stroke-foreground" strokeWidth={1.8} />
          </svg>
          {["起点", "终点", "淡入", "淡出"].map((label, index) => (
            <label key={label} className="flex items-center gap-3 text-sm">
              {label}
              <input
                className="min-w-0 flex-1 accent-foreground"
                type="range"
                min={0}
                step="any"
                max={index < 2 ? source.audio.duration : Math.max(0, end - start)}
                value={range[index]}
                onChange={(event) => {
                  const next = [...range];
                  next[index] = Number(event.target.value);
                  const duration = Math.max(0, next[1] - next[0]);
                  next[2] = Math.min(next[2], duration);
                  next[3] = Math.min(next[3], duration);
                  setRange(next);
                  setUrl("");
                }}
              />
              <span className="w-20 text-right tabular-nums">{range[index].toFixed(2)} 秒</span>
            </label>
          ))}
          {end <= start && (
            <p role="alert" className="text-sm text-destructive">
              终点须晚于起点
            </p>
          )}
          <Button disabled={end <= start} onClick={render}>
            <Scissors />
            裁剪试听
          </Button>
          {url && (
            <div className="flex flex-wrap items-center gap-3">
              <audio className="w-full" controls src={url} />
              <a className="inline-flex items-center gap-2 text-sm" href={url} download="clip.wav">
                <Download className="size-4" />
                下载 WAV
              </a>
              <SaveAsset key={url} source={url} name="clip.wav" />
            </div>
          )}
        </>
      )}
    </div>
  );
}
