import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { AudioLines, FolderOpen, Upload } from "lucide-react";
import { AssetPickerDialog } from "@/components/assets/asset-picker-dialog";
import { Button } from "@/components/ui/button";
import { Mixer } from "./mixer";

export function Trimmer({
  ref,
  active,
}: {
  ref: Ref<{ load: (name: string, url: string) => Promise<void> }>;
  active: boolean;
}) {
  useImperativeHandle(ref, () => ({ load }));
  const request = useRef(0);
  const file = useRef<HTMLInputElement>(null);
  const [picker, setPicker] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [source, setSource] = useState<{ id: number; name: string; audio: AudioBuffer }>();
  async function load(name: string, input: File | string) {
    const current = ++request.current;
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
      if (current !== request.current) return;
      if (blob.size > 32 * 1024 * 1024) {
        setError("请选择不超过 32 MB 的音频");
        return;
      }
      const audio = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(
        await blob.arrayBuffer(),
      );
      if (current !== request.current) return;
      if (audio.numberOfChannels > 2 || audio.duration > 300) {
        setError("仅支持 5 分钟以内的单声道或立体声音频");
        return;
      }
      setSource({ id: current, name, audio });
    } catch {
      if (current === request.current) setError("音频读取失败，请检查文件格式或素材权限");
    } finally {
      if (current === request.current) setLoading(false);
    }
  }
  return (
    <div
      className="space-y-5 tabular-nums"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        const selected = event.dataTransfer.files[0];
        if (selected && !loading) void load(selected.name, selected);
      }}
    >
      {!source && !loading && (
        <button
          type="button"
          onClick={() => file.current?.click()}
          className="flex w-full flex-col items-center gap-3 rounded-lg border border-dashed border-chrome-border bg-muted/40 py-12 hover:bg-muted focus-visible:outline-beam"
        >
          <AudioLines className="size-10 text-beam" />
          <span className="font-medium">导入音频</span>
          <span className="text-sm text-muted-foreground">
            单声道或立体声 · 最长 5 分钟 · 32 MB
          </span>
        </button>
      )}
      <div className={`flex flex-wrap items-center gap-2 ${source ? "" : "justify-center"}`}>
        {source && (
          <h3 className="min-w-0 basis-full truncate font-medium sm:flex-1">{source.name}</h3>
        )}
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
      {source && (
        <div hidden={loading}>
          <Mixer
            key={source.id}
            audio={source.audio}
            name={source.name}
            active={active && !loading}
          />
        </div>
      )}
    </div>
  );
}
