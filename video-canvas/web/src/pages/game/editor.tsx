import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Copy, Eraser, Pause, Play, Plus, Redo2, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  atlas,
  columns,
  level,
  paint,
  rows,
  sampleMap,
  splitSheet,
  type Artwork,
  type Sprite,
} from "./editor-model";

const bar = "flex flex-wrap items-center gap-2 text-sm";
const field = "rounded-lg border border-chrome-border bg-chrome p-2 text-sm";
const palette = [
  "#14213d",
  "#f8fafc",
  "#f97316",
  "#fde047",
  "#4ade80",
  "#2dd4bf",
  "#38bdf8",
  "#a78bfa",
  "#fb7185",
];
const tileColors = ["#14213d", "#627995", "#fb923c", "#34d399"];
const rgba = (color: string) => Number.parseInt(color.slice(1) + "ff", 16);
const empty = (size: number): Sprite => ({
  width: size,
  height: size,
  fps: 8,
  frames: [Array(size * size).fill(0)],
});
const initial = empty(16);

function bitmap(canvas: HTMLCanvasElement, width: number, height: number, frames: number[][]) {
  canvas.width = width * frames.length;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  frames.forEach((frame, index) => {
    const image = context.createImageData(width, height);
    const view = new DataView(image.data.buffer);
    frame.forEach((pixel, pos) => view.setUint32(pos * 4, pixel));
    context.putImageData(image, index * width, 0);
  });
}

export function sheet(sprite: Sprite) {
  const canvas = document.createElement("canvas");
  bitmap(canvas, sprite.width, sprite.height, sprite.frames);
  return canvas.toDataURL();
}

function download(filename: string, source: string) {
  const link = document.createElement("a");
  link.href = source;
  link.download = filename;
  link.click();
}
function jsonFile(name: string, value: unknown) {
  download(
    name,
    "data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(value)),
  );
}

function Frame({ sprite, index }: { sprite: Sprite; index: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    bitmap(ref.current!, sprite.width, sprite.height, [sprite.frames[index]]);
  }, [sprite, index]);
  return <canvas ref={ref} className="h-full w-full object-contain [image-rendering:pixelated]" />;
}

function Preview({ sprite, index }: { sprite: Sprite; index: number }) {
  const [playing, setPlaying] = useState(false),
    [step, setStep] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setStep((current) => current + 1), 1000 / sprite.fps);
    return () => window.clearInterval(timer);
  }, [playing, sprite.fps]);
  return (
    <div className={bar}>
      <div className="size-24 rounded-lg bg-muted">
        <Frame sprite={sprite} index={playing ? step % sprite.frames.length : index} />
      </div>
      <Button
        variant="outline"
        disabled={sprite.frames.length < 2}
        onClick={() => setPlaying(!playing)}
      >
        {playing ? <Pause /> : <Play />}
        {playing ? "暂停" : "预览"}
      </Button>
    </div>
  );
}

export function Editor({
  draft,
  bind,
  map,
}: {
  draft: Artwork & { image?: string; result: string };
  bind: (art: Artwork) => void;
  map: boolean;
}) {
  const sprite = draft.sprite ?? initial,
    tiles = draft.tiles ?? sampleMap;
  const [selected, setSelected] = useState(0),
    [color, setColor] = useState(palette[2]),
    [erase, setErase] = useState(false),
    [tile, setTile] = useState(1);
  const [across, setAcross] = useState(1),
    [down, setDown] = useState(1),
    [message, setMessage] = useState("");
  const [past, setPast] = useState<Artwork[]>([]),
    [future, setFuture] = useState<Artwork[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null),
    stroke = useRef<{ last: number; pixels: number[] } | null>(null);
  const index = Math.min(selected, sprite.frames.length - 1);
  const width = map ? columns : sprite.width,
    height = map ? rows : sprite.height;
  const pixels = map ? tiles : sprite.frames[index];
  const snapshot = map ? { tiles: draft.tiles } : { sprite: draft.sprite };
  const [grid, setGrid] = useState(true);
  function remember() {
    setPast((history) => [...history.slice(-39), snapshot]);
    setFuture([]);
    setMessage("");
  }
  function change(art: Artwork) {
    remember();
    bind(art);
  }
  function replaceFrame(data: number[]) {
    return { ...sprite, frames: sprite.frames.map((frame, pos) => (pos === index ? data : frame)) };
  }
  useEffect(() => {
    bitmap(canvas.current!, width, height, [
      map ? tiles.map((value) => rgba(tileColors[value])) : pixels,
    ]);
  }, [width, height, map, tiles, pixels]);
  function draw(event: PointerEvent<HTMLCanvasElement>, start: boolean) {
    const target = event.currentTarget;
    if (!event.isPrimary || (!start && !target.hasPointerCapture(event.pointerId))) return;
    const rect = target.getBoundingClientRect();
    const column = Math.floor(((event.clientX - rect.left) * width) / rect.width),
      row = Math.floor(((event.clientY - rect.top) * height) / rect.height);
    if (column < 0 || column >= width || row < 0 || row >= height) return;
    const cell = row * width + column;
    if (start) {
      target.setPointerCapture(event.pointerId);
      remember();
      stroke.current = { last: cell, pixels };
    }
    const current = stroke.current;
    if (!current || (!start && current.last === cell)) return;
    const brush = map ? tile : erase ? 0 : rgba(color);
    const data =
      map && tile === 2
        ? current.pixels.map((value, pos) => (pos === cell ? 2 : value === 2 ? 0 : value))
        : paint(current.pixels, width, current.last, cell, brush);
    stroke.current = { last: cell, pixels: data };
    bind(map ? { tiles: data } : { sprite: replaceFrame(data) });
  }
  function addFrame(copy: boolean) {
    const frames = sprite.frames.slice();
    frames.splice(index + 1, 0, copy ? pixels.slice() : Array(width * height).fill(0));
    change({ sprite: { ...sprite, frames } });
    setSelected(index + 1);
  }
  async function importImage(src: string) {
    try {
      const image = new Image();
      image.src = src;
      await image.decode();
      const width = image.naturalWidth,
        height = image.naturalHeight;
      if (width * height > 128 * 128 * 32) throw new Error("图集过大，请先使用真像素转换");
      const source = document.createElement("canvas");
      source.width = width;
      source.height = height;
      const context = source.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const view = new DataView(context.getImageData(0, 0, width, height).data.buffer);
      const frames = splitSheet(
        Array.from({ length: width * height }, (_, pos) => view.getUint32(4 * pos)),
        width,
        height,
        across,
        down,
      );
      change({ sprite: { width: width / across, height: height / down, frames, fps: sprite.fps } });
      setSelected(0);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "导入失败");
    }
  }
  function importMap() {
    try {
      const parsed = JSON.parse(
        draft.result
          .trim()
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/```$/, ""),
      );
      change({ tiles: level(parsed.tiles).tiles });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "地图格式错误");
    }
  }
  let warning = "";
  if (map) {
    try {
      level(tiles);
    } catch (error) {
      warning = error instanceof Error ? error.message : "关卡无效";
    }
  }
  return (
    <section className="space-y-4">
      <div className={bar}>
        <Button
          variant="outline"
          title="撤销"
          aria-label="撤销"
          disabled={!past.length}
          onClick={() => {
            bind(past[past.length - 1]);
            setPast(past.slice(0, -1));
            setFuture([...future, snapshot]);
          }}
        >
          <Undo2 />
        </Button>
        <Button
          variant="outline"
          title="重做"
          aria-label="重做"
          disabled={!future.length}
          onClick={() => {
            bind(future[future.length - 1]);
            setPast([...past, snapshot]);
            setFuture(future.slice(0, -1));
          }}
        >
          <Redo2 />
        </Button>
        <label>
          <input
            type="checkbox"
            checked={grid}
            onChange={(event) => setGrid(event.target.checked)}
          />{" "}
          网格
        </label>
        <span className="text-muted-foreground tabular-nums">
          {width} × {height}
        </span>
        {map ? (
          ["空地", "墙体", "出生点", "站点"].map((label, pos) => (
            <Button
              key={label}
              variant={tile === pos ? "default" : "outline"}
              onClick={() => setTile(pos)}
            >
              <span className="size-3 rounded-sm" style={{ background: tileColors[pos] }} />
              {label}
            </Button>
          ))
        ) : (
          <>
            {palette.map((value) => (
              <button
                key={value}
                aria-label={value}
                title={value}
                className="size-7 rounded-md border aria-pressed:ring-2 aria-pressed:ring-ring"
                style={{ background: value }}
                aria-pressed={!erase && color === value}
                onClick={() => {
                  setColor(value);
                  setErase(false);
                }}
              />
            ))}
            <input
              aria-label="自定义画笔颜色"
              type="color"
              value={color}
              onChange={(event) => {
                setColor(event.target.value);
                setErase(false);
              }}
            />
            <Button
              title="橡皮擦"
              aria-label="橡皮擦"
              variant={erase ? "default" : "outline"}
              onClick={() => setErase(!erase)}
            >
              <Eraser />
            </Button>
          </>
        )}
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div
          className="relative mx-auto w-full overflow-hidden rounded-lg border bg-muted"
          style={{
            maxWidth: map ? 800 : Math.min(560, (560 * width) / height),
            aspectRatio: `${width}/${height}`,
          }}
        >
          <canvas
            aria-label={map ? "地图画板" : "像素画板"}
            ref={canvas}
            onPointerDown={(event) => draw(event, true)}
            onPointerMove={(event) => draw(event, false)}
            onLostPointerCapture={() => {
              stroke.current = null;
            }}
            className="block size-full touch-none cursor-crosshair [image-rendering:pixelated]"
          />
          {grid && (
            <div
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  "linear-gradient(to right,currentColor 1px,transparent 1px),linear-gradient(to bottom,currentColor 1px,transparent 1px)",
                backgroundSize: `${100 / width}% ${100 / height}%`,
              }}
            />
          )}
        </div>
        <div className="space-y-4">
          {map ? (
            <>
              <h3>送达关卡 · {tiles.filter((value) => value === 3).length} 个站点</h3>
              <p role="status" className={warning ? "text-destructive" : "text-muted-foreground"}>
                {warning || "全部站点可达"}
              </p>
              <div className={bar}>
                <Button disabled={!draft.result} onClick={importMap}>
                  从文稿导入地图
                </Button>
                <Button variant="outline" onClick={() => change({ tiles: sampleMap })}>
                  重置地图
                </Button>
                {draft.tiles && (
                  <Button variant="ghost" onClick={() => change({ tiles: undefined })}>
                    解除地图绑定
                  </Button>
                )}
                <Button disabled={!!warning} onClick={() => jsonFile("level.json", level(tiles))}>
                  导出地图 JSON
                </Button>
              </div>
            </>
          ) : (
            <>
              <Preview sprite={sprite} index={index} />
              <label className={bar}>
                帧率{" "}
                <input
                  type="range"
                  min={1}
                  max={24}
                  value={sprite.fps}
                  onChange={(event) =>
                    change({ sprite: { ...sprite, fps: Number(event.target.value) } })
                  }
                />
                {sprite.fps} FPS
              </label>
              <div className={bar}>
                {[16, 32, 64, 128].map((size) => (
                  <Button
                    key={size}
                    variant="outline"
                    onClick={() => {
                      change({ sprite: empty(size) });
                      setSelected(0);
                    }}
                  >
                    新建 {size}²
                  </Button>
                ))}
              </div>
              <div className={bar}>
                {["列", "行"].map((label, pos) => (
                  <label key={label}>
                    {label}{" "}
                    <input
                      type="number"
                      min={1}
                      max={32}
                      className={`${field} w-16`}
                      value={pos ? down : across}
                      onChange={(event) => (pos ? setDown : setAcross)(Number(event.target.value))}
                    />
                  </label>
                ))}
              </div>
              <input
                type="file"
                className={`${field} w-full`}
                aria-label="导入精灵图集"
                accept="image/png,image/webp"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) {
                    const url = URL.createObjectURL(file);
                    void importImage(url).finally(() => URL.revokeObjectURL(url));
                  }
                }}
              />
              {draft.image && (
                <Button variant="outline" onClick={() => void importImage(draft.image!)}>
                  导入已绑定角色
                </Button>
              )}
              <div className={bar}>
                <Button onClick={() => download("sprite-sheet.png", sheet(sprite))}>
                  图集 PNG
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    jsonFile(
                      "sprite-sheet.json",
                      atlas(width, height, sprite.frames.length, sprite.fps),
                    )
                  }
                >
                  帧表 JSON
                </Button>
              </div>
            </>
          )}
          {message && (
            <p role="alert" className="text-destructive">
              {message}
            </p>
          )}
        </div>
      </div>
      {!map && (
        <div className={bar}>
          <Button
            variant="outline"
            disabled={sprite.frames.length >= 32}
            onClick={() => addFrame(false)}
          >
            <Plus />
            空帧
          </Button>
          <Button
            variant="outline"
            disabled={sprite.frames.length >= 32}
            onClick={() => addFrame(true)}
          >
            <Copy />
            复制帧
          </Button>
          <Button
            variant="outline"
            disabled={sprite.frames.length === 1}
            onClick={() => {
              change({
                sprite: { ...sprite, frames: sprite.frames.filter((_, pos) => pos !== index) },
              });
              setSelected(Math.max(0, index - 1));
            }}
          >
            <Trash2 />
            删除帧
          </Button>
          {sprite.frames.map((_, pos) => (
            <button
              key={pos}
              title={`第 ${pos + 1} 帧`}
              aria-label={`第 ${pos + 1} 帧`}
              aria-pressed={pos === index}
              onClick={() => setSelected(pos)}
              className="size-12 rounded-md border bg-muted p-1 aria-pressed:ring-2 aria-pressed:ring-ring"
            >
              <Frame sprite={sprite} index={pos} />
            </button>
          ))}
          {draft.sprite && (
            <Button variant="ghost" onClick={() => change({ sprite: undefined })}>
              解除动画绑定
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
