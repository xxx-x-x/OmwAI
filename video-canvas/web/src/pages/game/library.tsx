import { useState } from "react";
import { FolderOpen, FolderPlus, X } from "lucide-react";
import { AssetPickerDialog } from "@/components/assets/asset-picker-dialog";
import { Button } from "@/components/ui/button";
import { uploadAsset } from "@/api/asset";
import { addToLibrary } from "@/api/asset-library";
import type { ModelInfo } from "@/api/model/type";
import type { ComposerRef } from "@/utils/conversation/submission";
import { acceptableRefKinds } from "@/utils/tasks/capabilities";
import { appendAssets } from "./generation";

export function References({
  model,
  refs,
  onChange,
  disabled,
  tile = false,
}: {
  tile?: boolean;
  model?: ModelInfo;
  refs: ComposerRef[];
  onChange: (items: ComposerRef[]) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false),
    [error, setError] = useState("");
  const kinds = acceptableRefKinds(model?.capabilities);
  if (!kinds.length && !refs.length && !open) return null;
  const remaining =
    kinds.reduce((sum, kind) => sum + (model?.capabilities.refs[kind].max ?? 0), 0) - refs.length;
  const reason = !model
    ? "暂无可用模型"
    : !kinds.length
      ? "该模型不支持参考素材"
      : remaining <= 0
        ? "参考素材已满"
        : "";
  return (
    <div
      className={`flex flex-wrap items-center gap-2 text-xs text-muted-foreground ${tile ? "max-w-full sm:max-w-60" : ""}`}
    >
      <Button
        variant="outline"
        type="button"
        className={
          tile
            ? "size-20 flex-col rounded-xl border-dashed border-chrome-border bg-muted text-xs text-muted-foreground hover:text-foreground"
            : "rounded-full border-chrome-border bg-chrome"
        }
        disabled={disabled || !!reason}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        <FolderOpen />
        {tile ? "参考素材" : "资产库"}
      </Button>
      {reason && <span>{reason}</span>}
      {refs.map((ref) => (
        <span
          key={ref.id}
          className="inline-flex max-w-full items-center gap-2 rounded-lg bg-muted px-2 py-1"
        >
          {ref.kind === "image" && (
            <img src={ref.url} alt="" className="size-8 rounded object-cover" />
          )}
          <span className="max-w-36 truncate" title={ref.name}>
            {ref.name}
          </span>
          <button
            type="button"
            disabled={disabled}
            aria-label={`移除 ${ref.name}`}
            className="grid size-7 shrink-0 place-items-center rounded-full hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            title="移除参考"
            onClick={() => {
              setError("");
              onChange(refs.filter((item) => item.id !== ref.id));
            }}
          >
            <X className="size-4" />
          </button>
        </span>
      ))}
      {error && (
        <span role="alert" className="text-destructive">
          {error}
        </span>
      )}
      <AssetPickerDialog
        open={open}
        onOpenChange={setOpen}
        kind={kinds.length === 1 ? kinds[0] : undefined}
        limit={Math.max(1, remaining)}
        confirmLabel="添加参考"
        reasonOf={(asset) => {
          if (!model || !kinds.includes(asset.kind)) return "模型不支持这种素材";
          try {
            appendAssets(model, refs, [asset]);
            return null;
          } catch (caught) {
            return caught instanceof Error ? caught.message : "不可用";
          }
        }}
        onConfirm={(assets) => {
          if (!model) return;
          try {
            onChange(appendAssets(model, refs, assets));
            setError("");
          } catch (caught) {
            setError(caught instanceof Error ? caught.message : "参考素材添加失败");
          }
        }}
      />
    </div>
  );
}

export function SaveAsset({
  assetId,
  source,
  name,
}: {
  assetId?: string;
  source?: string;
  name?: string;
}) {
  const [pending, setPending] = useState(false),
    [saved, setSaved] = useState(""),
    [error, setError] = useState("");
  const identity = assetId ?? source;
  async function save() {
    if (!identity || pending) return;
    setPending(true);
    setError("");
    try {
      let id = assetId;
      if (!id && source && name) {
        const blob = await (await fetch(source)).blob();
        id = (await uploadAsset(new File([blob], name, { type: blob.type }))).id;
      }
      if (!id) throw new Error("素材不可用");
      await addToLibrary(id, null, name);
      setSaved(identity);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "保存失败，请重试");
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <Button
        variant="outline"
        disabled={pending || !identity || identity === saved}
        onClick={() => void save()}
      >
        <FolderPlus />
        {pending ? "保存中…" : identity === saved ? "已加入资产库" : "加入资产库"}
      </Button>
      {error && (
        <span role="alert" className="text-destructive text-sm">
          {error}
        </span>
      )}
    </>
  );
}
