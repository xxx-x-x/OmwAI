import { useEffect, useState } from "react";
import { Download, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GameSelect } from "./game-select";
import { AssetPickerDialog } from "@/components/assets/asset-picker-dialog";
import { SaveAsset } from "./library";
import { detectGrid, recover, sound } from "@/utils/game";
import { defaults, engineFiles, parseRules, webPage } from "./export";
import { Editor, sheet } from "./editor";
import { level, routeBudget, type Artwork } from "./editor-model";

const control = "max-w-full rounded-lg border border-chrome-border bg-chrome px-3 py-2 text-sm";
const row = "flex flex-wrap items-center gap-3";
export type Assets = Artwork & { image?: string; audio?: string; rules?: typeof defaults };
type Bind = (assets: Assets) => void;

function fileData(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function download(name: string, content: string) {
  const anchor = document.createElement("a");
  anchor.download = name;
  anchor.href = URL.createObjectURL(
    new Blob([content], { type: name.endsWith(".html") ? "text/html" : "text/plain" }),
  );
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}

function Pixel({ bind, url }: { bind: Bind; url?: string }) {
  const [picker, setPicker] = useState(false);
  const [image, setImage] = useState<ImageData>();
  const [preview, setPreview] = useState("");
  const [grid, setGrid] = useState([1, 1, 0, 0]);
  const [size, setSize] = useState(0);
  const [output, setOutput] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  async function load(source: string) {
    setLoading(true);
    setOutput("");
    setMessage("");
    setImage(undefined);
    setPreview("");
    try {
      const picture = new Image();
      picture.crossOrigin = "anonymous";
      picture.src = source;
      await picture.decode();
      const canvas = document.createElement("canvas");
      const width = picture.naturalWidth,
        height = picture.naturalHeight;
      if (width * height > 16777216 || Math.max(width, height) > 8192)
        throw new Error("图片过大，请裁剪至 1600 万像素内，单边不超过 8192");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d")!;
      context.drawImage(picture, 0, 0);
      const raster = context.getImageData(0, 0, width, height);
      const detected = detectGrid(raster);
      setImage(raster);
      setPreview(canvas.toDataURL());
      setGrid([...(detected ?? [1, 1]), 0, 0]);
      setSize(0);
      setMessage(
        `${width} × ${height} · ${detected ? "已检测规则网格，请确认" : "未识别规则网格，请手调或选择有损缩小"}`,
      );
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "图片读取失败");
    } finally {
      setLoading(false);
    }
  }
  function convert() {
    if (!image) return;
    try {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d")!;
      if (size) {
        const original = document.createElement("canvas");
        original.width = image.width;
        original.height = image.height;
        original.getContext("2d")!.putImageData(image, 0, 0);
        canvas.width = size;
        canvas.height = size;
        context.imageSmoothingEnabled = false;
        const ratio = size / Math.max(image.width, image.height);
        const width = Math.max(1, Math.round(image.width * ratio)),
          height = Math.max(1, Math.round(image.height * ratio));
        context.drawImage(
          original,
          Math.floor((size - width) / 2),
          Math.floor((size - height) / 2),
          width,
          height,
        );
      } else {
        const [stepX, stepY, left, top] = grid;
        if (
          Math.max(stepX, stepY) > 128 ||
          Math.max(image.width / stepX, image.height / stepY) > 2048
        )
          throw new Error("每格上限 128，输出单边上限 2048");
        const result = recover(image, stepX, stepY, left, top);
        canvas.width = result.width;
        canvas.height = result.height;
        context.putImageData(new ImageData(result.data, result.width, result.height), 0, 0);
      }
      setOutput(canvas.toDataURL());
      setMessage(`输出 ${canvas.width} × ${canvas.height} PNG`);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "转换失败");
    }
  }
  return (
    <section className="space-y-4">
      <div className={row}>
        <input
          type="file"
          disabled={loading}
          aria-label="像素源图"
          className={control}
          accept="image/png,image/jpeg,image/webp"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              const src = URL.createObjectURL(file);
              void load(src).finally(() => URL.revokeObjectURL(src));
            }
          }}
        />
        <Button variant="outline" disabled={loading} onClick={() => setPicker(true)}>
          从资产库选择
        </Button>
        <AssetPickerDialog
          open={picker}
          onOpenChange={setPicker}
          kind="image"
          limit={1}
          onConfirm={(items) => {
            if (items[0]) void load(items[0].url);
          }}
        />
        {url && (
          <Button variant="outline" disabled={loading} onClick={() => void load(url)}>
            使用图片候选
          </Button>
        )}
      </div>
      <div className={row}>
        <GameSelect
          label="转换模式"
          value={String(size)}
          options={[
            { value: "0", label: "真像素 · 按格还原", detail: "按原图网格提取代表色" },
            ...[16, 32, 64, 128, 256].map((value) => ({
              value: String(value),
              label: `有损缩放 · ${value} × ${value}`,
              detail: "保留比例，空白区域透明",
            })),
          ]}
          onChange={(value) => {
            setSize(Number(value));
            setOutput("");
          }}
        />
        {!size &&
          ["格宽", "格高", "左裁", "上裁"].map((label, index) => (
            <label className="text-sm" key={label}>
              {label}{" "}
              <input
                className={`${control} w-20`}
                type="number"
                min={index < 2 ? 1 : 0}
                value={grid[index]}
                onChange={(event) => {
                  setOutput("");
                  setGrid(
                    grid.map((value, pos) => (index === pos ? Number(event.target.value) : value)),
                  );
                }}
              />
            </label>
          ))}
        <Button disabled={!image || loading} onClick={convert}>
          转换
        </Button>
      </div>
      <p role="status" className="text-muted-foreground text-sm">
        {loading ? "正在检测网格…" : message}
      </p>
      <div className="grid grid-cols-2 gap-3">
        {[preview, output].map(
          (src, index) =>
            src && (
              <img
                key={index}
                src={src}
                alt={index ? "还原结果" : "输入原图"}
                className="aspect-square w-full max-w-80 bg-muted object-contain [image-rendering:pixelated]"
              />
            ),
        )}
      </div>
      {output && (
        <div className={row}>
          <a className="underline" href={output} download="sprite.png">
            下载 PNG
          </a>
          <SaveAsset source={output} name="sprite.png" />
          <Button onClick={() => bind({ image: output })}>绑定静态角色</Button>
        </div>
      )}
    </section>
  );
}

export function Effects({ bind }: { bind?: Bind }) {
  const [values, setValues] = useState([420, 1250, 220, 0]);
  const [clip, setClip] = useState("");
  useEffect(() => {
    let disposed = false;
    const [start, end, ms, noise] = values;
    void fileData(
      new Blob([sound(start, end, ms / 1000, noise / 100)], { type: "audio/wav" }),
    ).then((value) => {
      if (!disposed) setClip(value);
    });
    return () => {
      disposed = true;
    };
  }, [values]);
  return (
    <section className="max-w-xl space-y-5">
      <div className={row}>
        {Object.entries({
          拾取: [420, 1250, 220, 0],
          起跳: [160, 580, 300, 4],
          推进: [320, 55, 800, 70],
          界面确认: [840, 620, 100, 0],
        }).map(([name, preset]) => (
          <Button key={name} variant="outline" onClick={() => setValues(preset)}>
            {name}
          </Button>
        ))}
      </div>
      {["起始 Hz", "结束 Hz", "时长 ms", "噪声 %"].map((label, index) => (
        <label className="flex items-center gap-4 text-sm" key={label}>
          {label}
          <input
            type="range"
            className="min-w-0 grow"
            min={index === 3 ? 0 : 20}
            max={[3000, 3000, 2000, 100][index]}
            value={values[index]}
            onChange={(event) =>
              setValues(
                values.map((value, pos) => (index === pos ? Number(event.target.value) : value)),
              )
            }
          />
          <span className="w-10 tabular-nums">{values[index]}</span>
        </label>
      ))}
      {clip && (
        <div className={row}>
          <audio className="max-w-full" controls src={clip} />
          <a className="underline" href={clip} download="effect.wav">
            下载 WAV
          </a>
          <SaveAsset source={clip} name="effect.wav" />
          {bind && <Button onClick={() => bind({ audio: clip })}>绑定为到站音效</Button>}
        </div>
      )}
    </section>
  );
}

function Playtest({ draft, bind }: { draft: Assets & { result: string }; bind: Bind }) {
  const rules = draft.rules ?? defaults;
  const [buildResult, setBuildResult] = useState<
      Artwork & {
        spec: typeof defaults;
        image?: string;
        audio?: string;
        html: string;
      }
    >(),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  const page =
    buildResult?.spec === rules &&
    buildResult.sprite === draft.sprite &&
    buildResult.tiles === draft.tiles &&
    buildResult.image === draft.image &&
    buildResult.audio === draft.audio
      ? buildResult.html
      : "";
  const files = engineFiles(rules);
  const mode = rules.mode ?? "delivery";
  let report = "",
    invalid = false;
  if (draft.tiles) {
    try {
      const map = level(draft.tiles);
      const budget = routeBudget(map, rules.goal, rules.speed);
      report =
        mode === "collect"
          ? `全部 ${map.ports.length} 个站点转为收集点`
          : mode === "sprint"
            ? `巡航路线 · ${map.ports.length} 站`
            : `四向路线 ${budget.steps} 格 · 预计 ${budget.seconds} 秒${budget.seconds > rules.seconds ? "，超过当前时限" : ""}`;
    } catch (caught) {
      invalid = true;
      report = caught instanceof Error ? caught.message : "关卡无效";
    }
  }
  function apply(text: string) {
    try {
      bind({ rules: parseRules(text) });
      setError("");
      setBuildResult(undefined);
    } catch {
      setError("需要有效的 JSON：title、speed (80–500)、seconds (5–120)、goal (1–20)");
    }
  }
  async function build() {
    setLoading(true);
    setError("");
    try {
      const [runtime, license] = await Promise.all([
        import("../../../node_modules/phaser/dist/phaser.min.js?raw"),
        import("../../../node_modules/phaser/LICENSE.md?raw"),
      ]);
      const sprite = draft.sprite;
      if (sprite && !sprite.frames.some((frame) => frame.some((pixel) => pixel !== 0)))
        throw new Error("精灵动画为空，请绘制角色或解除动画绑定");
      setBuildResult({
        sprite,
        tiles: draft.tiles,
        spec: rules,
        image: draft.image,
        audio: draft.audio,
        html: webPage(
          rules,
          runtime.default,
          license.default,
          sprite ? sheet(sprite) : draft.image,
          draft.audio,
          {
            tiles: draft.tiles,
            animation: sprite
              ? {
                  width: sprite.width,
                  height: sprite.height,
                  count: sprite.frames.length,
                  fps: sprite.fps,
                }
              : undefined,
          },
        ),
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "试玩引擎加载失败，请重试");
    } finally {
      setLoading(false);
    }
  }
  return (
    <section className="space-y-5">
      <div className={row}>
        <b>{rules.title}</b>
        <GameSelect
          label="玩法"
          value={mode}
          disabled={loading}
          options={[
            { value: "delivery", label: "顺序送达", detail: "依次抵达指定站点" },
            { value: "collect", label: "自由收集", detail: "任意顺序收集全部能量" },
            { value: "sprint", label: "限时巡航", detail: "倒计时内挑战最高分" },
          ]}
          onChange={(value) => apply(JSON.stringify({ ...rules, mode: value }))}
        />
        <Button
          variant="outline"
          disabled={!draft.result || loading}
          onClick={() => apply(draft.result)}
        >
          从文稿读取玩法 JSON
        </Button>
        <Button
          variant="outline"
          disabled={loading}
          onClick={() => apply(JSON.stringify(defaults))}
        >
          恢复默认参数
        </Button>
      </div>
      <div className={row}>
        {(["speed", "seconds", "goal"] as const)
          .filter(
            (key) => key !== "goal" || mode === "delivery" || (mode === "collect" && !draft.tiles),
          )
          .map((key, index) => (
            <label className="flex items-center gap-2 text-sm" key={key}>
              {["速度", "秒数", mode === "collect" ? "收集" : "送达"][index]}
              <input
                type="range"
                disabled={loading}
                min={[80, 5, 1][index]}
                max={[500, 120, 20][index]}
                value={rules[key]}
                onChange={(event) =>
                  apply(JSON.stringify({ ...rules, [key]: Number(event.target.value) }))
                }
              />
              {rules[key]}
            </label>
          ))}
      </div>
      {report && (
        <p className={invalid ? "text-destructive" : "text-muted-foreground"} role="status">
          {report}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className={row}>
        <Button disabled={loading || invalid} onClick={() => void build()}>
          <Play />
          {loading ? "加载中" : "生成试玩"}
        </Button>
        {page && (
          <Button variant="outline" onClick={() => download("game.html", page)}>
            <Download />
            离线 HTML
          </Button>
        )}
      </div>
      {page && (
        <iframe
          sandbox="allow-scripts"
          title="游戏试玩"
          className="aspect-[800/440] w-full border-0"
          srcDoc={page}
        />
      )}
      <h3 className="font-medium">基础送达源码 · 不含自定义关卡与动画 · 未编译验证</h3>
      <div className={row}>
        {Object.entries(files).map(([name, content]) => (
          <Button variant="outline" key={name} onClick={() => download(name, content)}>
            <Download />
            {name}
          </Button>
        ))}
      </div>
      <div className="space-y-2 text-sm text-muted-foreground">
        <p>Godot 4 · 挂到 800 × 440 场景的 Node2D，绑定同父节点的 ship、port 和可选 effect。</p>
        <p>Unity · 使用正交相机和传统 Input，脚本挂在角色上，指定 port 和可选 AudioSource。</p>
        <p>
          Unreal · 将头文件和实现放入 C++ 模块，编译后在场景绑定 Ship、Port 和 Effect，地面需响应
          Visibility。
        </p>
      </div>
    </section>
  );
}

export function Workbench({
  draft,
  bind,
  url,
  mode,
}: {
  draft: Assets & { result: string };
  bind: Bind;
  url?: string;
  mode: string;
}) {
  return (
    <div className="space-y-4">
      {mode === "精灵动画" || mode === "地图关卡" ? (
        <Editor key={mode} draft={draft} bind={bind} map={mode === "地图关卡"} />
      ) : mode === "真像素转换" ? (
        <Pixel bind={bind} url={url} />
      ) : mode === "游戏音效" ? (
        <Effects bind={bind} />
      ) : (
        <Playtest draft={draft} bind={bind} />
      )}
      <div className={row}>
        {draft.sprite && (
          <span className="text-muted-foreground text-sm">
            试玩角色：动画 · {draft.sprite.frames.length} 帧
            {draft.image ? "（优先于静态角色）" : ""}
          </span>
        )}
        {draft.image && (
          <>
            <img
              className="size-14 object-contain [image-rendering:pixelated]"
              src={draft.image}
              alt="已绑定角色"
            />
            <Button variant="ghost" onClick={() => bind({ image: undefined })}>
              移除角色
            </Button>
          </>
        )}
        {draft.audio && (
          <>
            <audio controls className="max-w-full" src={draft.audio} />
            <Button variant="ghost" onClick={() => bind({ audio: undefined })}>
              移除音效
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
