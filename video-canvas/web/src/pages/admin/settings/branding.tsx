import { useState } from "react";
import { RotateCcw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { getBranding, updateBranding } from "@/api/admin/settings";
import type { Branding } from "@/api/admin/settings/type";
import { PageHeader, PageHeaderHeading, PageHeaderTitle } from "@/components/admin-ui/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminStore } from "@/store/admin";
import { applyBranding, brandName, defaultBranding } from "@/store/branding";
import { canManageInfra } from "@/utils/admin/role";
import { ReadOnlyNotice } from "../shared";
import { SettingsError, SettingsSkeleton } from "./settings-state";
import { useSettings } from "./use-settings";

const images = [
  ["logo", "浅色 Logo"],
  ["dark_logo", "深色 Logo"],
  ["icon", "浏览器图标"],
] as const;

async function convertImage(file: File, limit: number) {
  if (
    file.size > 5 * 1024 * 1024 ||
    !["image/png", "image/jpeg", "image/webp", "image/svg+xml"].includes(file.type)
  )
    throw new Error();
  const source = URL.createObjectURL(file);
  try {
    const image = new window.Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context || !image.naturalWidth || !image.naturalHeight) throw new Error();
    for (let size = limit; size >= 96; size -= 32) {
      const scale = size / Math.max(image.naturalWidth, image.naturalHeight);
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const png = canvas.toDataURL("image/png");
      if (png.length <= 180000) return png;
    }
    throw new Error();
  } finally {
    URL.revokeObjectURL(source);
  }
}

function BrandForm({
  saved,
  onSaved,
  writable,
}: {
  saved: Branding;
  onSaved: (brand: Branding) => void;
  writable: boolean;
}) {
  const [draft, setDraft] = useState(saved);
  const [busy, setBusy] = useState(false);
  const dirty = (Object.keys(defaultBranding) as (keyof Branding)[]).some(
    (key) => draft[key] !== saved[key],
  );
  async function upload(key: (typeof images)[number][0], file: File) {
    setBusy(true);
    try {
      const png = await convertImage(file, key === "icon" ? 180 : 256);
      setDraft((prev) => ({ ...prev, [key]: png }));
    } catch {
      toast.error("请选择 5 MB 以内的有效 PNG、JPEG、WebP 或 SVG 图片");
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!writable || busy || !dirty) return;
    const next = {
      ...draft,
      name: draft.name.trim(),
      title: draft.title.trim(),
      description: draft.description.trim(),
    };
    setBusy(true);
    try {
      await updateBranding(next);
      applyBranding(next);
      setDraft(next);
      onSaved(next);
      toast.success("品牌设置已保存");
    } catch {
      return;
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="max-w-3xl"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <fieldset disabled={!writable || busy} className="min-w-0 space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-2 text-sm">
            网站名称
            <Input
              placeholder="连镜"
              maxLength={32}
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
          </label>
          <label className="grid gap-2 text-sm">
            网站标题
            <Input
              placeholder={brandName(draft)}
              maxLength={80}
              value={draft.title}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            />
          </label>
          <label className="grid gap-2 text-sm sm:col-span-2">
            网站描述
            <Input
              maxLength={200}
              value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            />
          </label>
        </div>
        <div className="divide-border divide-y border-y">
          {images.map(([key, label]) => {
            const preview =
              draft[key] || (key === "icon" ? "" : draft.logo || draft.dark_logo) || "/favicon.svg";
            return (
              <div key={key} className="flex items-center gap-3 py-4">
                <div
                  className={`grid size-14 shrink-0 place-items-center rounded-lg border ${key === "dark_logo" ? "bg-zinc-900" : "bg-white"}`}
                >
                  <img className="size-9 object-contain" src={preview} alt={label + "预览"} />
                </div>
                <span className="flex-1 text-sm">{label}</span>
                {writable && (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title={`移除${label}`}
                      aria-label={`移除${label}`}
                      disabled={!draft[key]}
                      onClick={() => setDraft({ ...draft, [key]: "" })}
                    >
                      <Trash2 />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => document.getElementById(`upload-${key}`)?.click()}
                    >
                      <Upload />
                      {draft[key] ? "替换" : "上传"}
                    </Button>
                    <input
                      hidden
                      id={`upload-${key}`}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (file) void upload(key, file);
                      }}
                    />
                  </>
                )}
              </div>
            );
          })}
        </div>
        {writable && (
          <div className="flex justify-between gap-2">
            <Button type="button" variant="ghost" onClick={() => setDraft(defaultBranding)}>
              <RotateCcw />
              恢复默认
            </Button>
            <Button type="submit" disabled={!dirty || busy}>
              保存设置
            </Button>
          </div>
        )}
      </fieldset>
    </form>
  );
}

export function Component() {
  const writable = canManageInfra(useAdminStore((state) => state.role));
  const { data, status, reload, setData } = useSettings(getBranding);
  return (
    <div className="h-full overflow-y-auto">
      <main className="px-4 py-6 lg:px-6">
        <PageHeader>
          <PageHeaderHeading>
            <PageHeaderTitle>品牌设置</PageHeaderTitle>
          </PageHeaderHeading>
        </PageHeader>
        {!writable && <ReadOnlyNotice className="mb-4" what="修改品牌设置" />}
        {status === "loading" && <SettingsSkeleton />}
        {status === "error" && <SettingsError onRetry={() => void reload()} />}
        {data && <BrandForm saved={data} onSaved={setData} writable={writable} />}
      </main>
    </div>
  );
}
