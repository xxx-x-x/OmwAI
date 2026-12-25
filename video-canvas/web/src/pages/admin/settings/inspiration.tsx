import { useEffect, useRef, useState } from "react";
import { Plus, Upload, Pencil, Trash2, Eye } from "lucide-react";
import { toast } from "sonner";
import { changeEntries, listEntries, loadCover, type Entry } from "@/api/inspiration";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/admin-ui/sheet";
import { Button } from "@/components/ui/button";
import { STYLE_CATEGORIES } from "@/constants/presets";
import { useAdminStore } from "@/store/admin";
import { canManageInfra } from "@/utils/admin/role";
import { compressCover, parseCases } from "@/utils/inspiration-import";

const labels: Record<string, string> = { pending: "待审核", published: "已上架", hidden: "已下架" };
const field = "rounded-md border bg-background px-3 py-2 text-sm min-w-0";
const categoryName = (id: string) => STYLE_CATEGORIES.find((group) => group.id === id)?.label ?? id;
const empty: Entry = {
  key: "",
  name: "",
  subject: "",
  prompt: "",
  source: "",
  author: "",
  tags: "",
  category: "",
  sort: 0,
  slot: 0,
  status: "pending",
  cover: "",
  views: 0,
  remixes: 0,
};

export function Component() {
  const allowed = canManageInfra(useAdminStore((state) => state.role));
  const [rows, setRows] = useState<Entry[]>([]);
  const [busy, setBusy] = useState("加载中");
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [checked, setChecked] = useState<string[]>([]);
  const [edit, setEdit] = useState<Entry>();
  const [covers, setCovers] = useState<Record<string, string>>({});
  const directory = useRef<HTMLInputElement>(null);
  const filtered = rows.filter(
    (row) =>
      (!status || row.status === status) &&
      [row.name, row.key, categoryName(row.category), row.tags, row.author, row.subject]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / 20));
  const current = Math.min(page, pages - 1);
  const shown = filtered.slice(current * 20, current * 20 + 20);
  const keys = shown.map((row) => row.key).join(",");
  const all = shown.length > 0 && shown.every((row) => checked.includes(row.key));
  async function refresh() {
    try {
      setRows(await listEntries(true));
      setCovers({});
      setChecked([]);
    } catch {
      toast.error("灵感列表加载失败");
    } finally {
      setBusy("");
    }
  }
  useEffect(() => {
    let active = true;
    void listEntries(true)
      .then((data) => {
        if (active) setRows(data);
      })
      .catch(() => {
        if (active) toast.error("灵感列表加载失败");
      })
      .finally(() => {
        if (active) setBusy("");
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    let stale = false;
    if (keys)
      for (const key of keys.split(","))
        void loadCover(key, true)
          .then((cover) => {
            if (!stale) setCovers((prev) => ({ ...prev, [key]: cover }));
          })
          .catch(() => { });
    return () => {
      stale = true;
    };
  }, [keys, rows]);
  async function mutate(action: string, body: Parameters<typeof changeEntries>[1]) {
    if (!allowed || busy) return;
    if (action === "publish") {
      if (!window.confirm(`已核实所选 ${checked.length} 条内容的图片和提示词授权，确认公开上架？`))
        return;
      body.authorized = true;
    }
    if (action === "delete" && !window.confirm(`永久删除 ${checked.length} 条内容及其收藏记录？`))
      return;
    setBusy("保存中");
    try {
      const count = await changeEntries(action, body);
      if (!count) throw new Error();
      setEdit(undefined);
      toast.success(action === "edit" || action === "import" ? "已保存到待审核" : "已更新");
      await refresh();
    } catch {
      toast.error("未能完成操作，请检查内容和权限");
      setBusy("");
    }
  }
  async function importDirectory(files: File[]) {
    if (!files.length || !allowed || busy) return;
    setBusy("正在核对案例");
    let added = 0;
    try {
      const paths = new Map(
        files.map((file) => [
          file.webkitRelativePath.slice(file.webkitRelativePath.indexOf("/")),
          file,
        ]),
      );
      const manifest = paths.get("/cases.json");
      if (!manifest) throw new Error("请选择含 cases.json 和 images 的 data 目录");
      const entries = parseCases(JSON.parse(await manifest.text()));
      const known = new Set(rows.map((row) => row.key));
      const pending = entries.filter((row) => !known.has(row.key));
      for (const row of pending)
        if (!paths.has(row.cover)) throw new Error(`缺少图片 ${row.cover}`);
      for (let index = 0; index < pending.length; index++) {
        const row = pending[index]!;
        setBusy(`导入 ${index + 1} / ${pending.length}`);
        const cover = await compressCover(paths.get(row.cover)!);
        added += await changeEntries("import", { items: [{ ...row, cover }] });
      }
      toast.success(`新增待审 ${added} 条，跳过 ${entries.length - added} 条`);
      setStatus("pending");
      setPage(0);
      setQuery("");
    } catch (error) {
      toast.error(
        `已导入 ${added} 条。${error instanceof Error ? error.message : "导入中断，可重试"}`,
      );
    } finally {
      await refresh();
    }
  }
  const selection = { keys: checked };
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-5 text-sm md:p-8">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold">灵感管理</h1>
        <span role="status" className="text-muted-foreground tabular-nums">
          {busy ||
            `${rows.length} 条内容 · ${rows.filter((row) => row.status === "pending").length} 待审`}
        </span>
        {allowed && (
          <>
            <input
              hidden
              type="file"
              multiple
              ref={directory}
              {...{ webkitdirectory: "" }}
              onChange={(event) => {
                void importDirectory(Array.from(event.target.files ?? []));
                event.target.value = "";
              }}
            />
            <Button variant="outline" disabled={!!busy} onClick={() => directory.current?.click()}>
              <Upload />
              导入目录
            </Button>
            <Button disabled={!!busy} onClick={() => setEdit({ ...empty })}>
              <Plus />
              新建内容
            </Button>
          </>
        )}
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={field}
          placeholder="搜索标题、分类、标签、作者"
          aria-label="搜索内容"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(0);
            setChecked([]);
          }}
        />
        <select
          className={field}
          aria-label="审核状态"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(0);
            setChecked([]);
          }}
        >
          <option value="">全部状态</option>
          {Object.entries(labels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {allowed && checked.length > 0 && (
          <>
            <span className="ml-auto">已选 {checked.length}</span>
            <Button disabled={!!busy} onClick={() => mutate("publish", selection)}>
              确认授权并上架
            </Button>
            <Button variant="outline" disabled={!!busy} onClick={() => mutate("hide", selection)}>
              下架
            </Button>
            <Button
              variant="outline"
              title="永久删除"
              aria-label="永久删除"
              disabled={!!busy}
              onClick={() => mutate("delete", selection)}
            >
              <Trash2 />
            </Button>
          </>
        )}
      </div>
      <div className="overflow-auto rounded-lg border">
        <table className="w-full text-left whitespace-nowrap [&_td]:px-3 [&_td]:py-2 [&_th]:p-3">
          <thead className="sticky top-0 bg-muted">
            <tr>
              <th>
                {allowed && (
                  <input
                    type="checkbox"
                    aria-label="全选本页"
                    checked={all}
                    onChange={() => setChecked(all ? [] : shown.map((row) => row.key))}
                  />
                )}
              </th>
              {["内容", "分类", "状态", "精选位", "浏览 / 收藏 / 同款", "排序", "操作"].map(
                (title) => (
                  <th key={title}>{title}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr className="border-t hover:bg-muted/50" key={row.key}>
                <td>
                  {allowed && (
                    <input
                      type="checkbox"
                      aria-label={row.name}
                      checked={checked.includes(row.key)}
                      onChange={() =>
                        setChecked((prev) =>
                          prev.includes(row.key)
                            ? prev.filter((key) => key !== row.key)
                            : [...prev, row.key],
                        )
                      }
                    />
                  )}
                </td>
                <td>
                  <div className="flex items-center gap-3">
                    {covers[row.key] ? (
                      <img
                        className="h-12 w-16 rounded object-cover"
                        alt=""
                        src={covers[row.key]}
                      />
                    ) : (
                      <div className="h-12 w-16 bg-muted" />
                    )}
                    <div className="max-w-64 truncate">
                      {row.name}
                      <div className="text-xs text-muted-foreground">
                        {row.subject ? "模板" : "作品"} · {row.author || row.key}
                      </div>
                    </div>
                  </div>
                </td>
                <td>{categoryName(row.category)}</td>
                <td>{labels[row.status]}</td>
                <td>
                  <select
                    className={field}
                    aria-label={`${row.name}精选位`}
                    disabled={!allowed || !!busy || row.status !== "published" || !!row.subject}
                    value={row.slot}
                    onChange={(event) =>
                      mutate("feature", { keys: [row.key], slot: Number(event.target.value) })
                    }
                  >
                    {["无", "主视觉", "右上", "右下"].map((label, index) => (
                      <option key={label} value={index}>
                        {label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="tabular-nums">
                  {row.views} / {row.favorites ?? 0} / {row.remixes}
                </td>
                <td>{row.sort}</td>
                <td>
                  <Button
                    variant="ghost"
                    aria-label={allowed ? "编辑" : "查看"}
                    disabled={!!busy || !covers[row.key]}
                    onClick={() => setEdit({ ...row, cover: covers[row.key]! })}
                  >
                    {allowed ? <Pencil /> : <Eye />}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && (
          <p className="p-10 text-center text-muted-foreground">{busy || "暂无匹配内容"}</p>
        )}
      </div>
      <footer className="flex items-center justify-end gap-3">
        <Button variant="outline" disabled={!!busy} onClick={() => void refresh()}>
          刷新
        </Button>
        <span className="mr-auto">共 {filtered.length} 条</span>
        <Button
          variant="outline"
          disabled={!current}
          onClick={() => {
            setPage(current - 1);
            setChecked([]);
          }}
        >
          上一页
        </Button>
        {current + 1} / {pages}
        <Button
          variant="outline"
          disabled={current + 1 >= pages}
          onClick={() => {
            setPage(current + 1);
            setChecked([]);
          }}
        >
          下一页
        </Button>
      </footer>
      <Sheet
        open={!!edit}
        onOpenChange={(open) => {
          if (!open) setEdit(undefined);
        }}
      >
        <SheetContent className="overflow-auto">
          <SheetHeader>
            <SheetTitle>{edit?.key ? "内容详情" : "新建内容"}</SheetTitle>
          </SheetHeader>
          {edit && (
            <div className="grid gap-4 px-5 pb-6 text-sm">
              {edit.cover && (
                <img src={edit.cover} alt={edit.name} className="max-h-64 w-full object-contain" />
              )}
              {edit.source && (
                <a href={edit.source} target="_blank" rel="noreferrer" className="underline">
                  核对原始来源 ↗
                </a>
              )}
              <fieldset disabled={!allowed || !!busy} className="grid gap-3">
                <input
                  type="file"
                  aria-label="上传封面"
                  accept="image/jpeg,image/webp,image/png"
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    setBusy("处理图片");
                    try {
                      const cover = await compressCover(file);
                      setEdit((prev) => (prev ? { ...prev, cover } : prev));
                    } catch {
                      toast.error("封面读取失败");
                    } finally {
                      setBusy("");
                    }
                  }}
                />
                {(
                  [
                    ["name", "标题"],
                    ["category", "分类"],
                    ["tags", "标签"],
                    ["subject", "模板默认主体（留空为作品）"],
                    ["source", "来源链接"],
                    ["author", "作者"],
                  ] as const
                ).map(([key, label]) => (
                  <label className="grid gap-1" key={key}>
                    {label}
                    <input
                      className={field}
                      value={edit[key]}
                      list={key === "category" ? "inspiration-categories" : undefined}
                      onChange={(event) => setEdit({ ...edit, [key]: event.target.value })}
                    />
                  </label>
                ))}
                <datalist id="inspiration-categories">
                  {[...new Set(rows.map((row) => row.category))].map((value) => (
                    <option key={value} value={value}>
                      {categoryName(value)}
                    </option>
                  ))}
                </datalist>
                <label className="grid gap-1">
                  排序
                  <input
                    className={field}
                    type="number"
                    value={edit.sort}
                    onChange={(event) => setEdit({ ...edit, sort: Number(event.target.value) })}
                  />
                </label>
                <label className="grid gap-1">
                  提示词
                  <textarea
                    rows={8}
                    className={field}
                    value={edit.prompt}
                    onChange={(event) => setEdit({ ...edit, prompt: event.target.value })}
                  />
                </label>
                {allowed && (
                  <Button
                    disabled={
                      !edit.name.trim() ||
                      !edit.category.trim() ||
                      !edit.prompt.trim() ||
                      !edit.cover
                    }
                    onClick={() =>
                      mutate(edit.key ? "edit" : "import", {
                        items: [{ ...edit, key: edit.key || `custom:${crypto.randomUUID()}` }],
                      })
                    }
                  >
                    保存并转为待审核
                  </Button>
                )}
              </fieldset>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
