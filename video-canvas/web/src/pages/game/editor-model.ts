export type Sprite = { width: number; height: number; fps: number; frames: number[][] };
export type Artwork = { sprite?: Sprite; tiles?: number[] };
export const columns = 20,
  rows = 11;
export const sampleMap = Array.from({ length: columns * rows }, (_, index) =>
  index === 102 ? 2 : index === 116 || index === 43 ? 3 : 0,
);

export function paint(source: number[], width: number, from: number, to: number, color: number) {
  const next = source.slice();
  const left = from % width,
    top = Math.floor(from / width);
  const dx = (to % width) - left,
    dy = Math.floor(to / width) - top;
  const length = Math.max(1, Math.abs(dx), Math.abs(dy));
  for (let step = 0; step <= length; step++)
    next[Math.round(top + (dy * step) / length) * width + Math.round(left + (dx * step) / length)] =
      color;
  return next;
}

export function splitSheet(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
  across: number,
  down: number,
) {
  if (
    ![width, height, across, down].every((value) => Number.isInteger(value) && value > 0) ||
    pixels.length !== width * height ||
    width % across ||
    height % down ||
    across * down > 32
  )
    throw new Error("请按行列等分图片，最多 32 帧");
  const frameWidth = width / across,
    frameHeight = height / down;
  if (Math.max(frameWidth, frameHeight) > 128)
    throw new Error("单帧上限 128 × 128，请先转换为真像素或调整切分行列");
  return Array.from({ length: across * down }, (_, frame) => {
    const start = Math.floor(frame / across) * frameHeight * width + (frame % across) * frameWidth;
    return Array.from(
      { length: frameWidth * frameHeight },
      (_, pixel) => pixels[start + Math.floor(pixel / frameWidth) * width + (pixel % frameWidth)],
    );
  });
}

export function atlas(width: number, height: number, count: number, fps: number) {
  return {
    image: "sprite-sheet.png",
    fps,
    frames: Array.from({ length: count }, (_, index) => ({
      x: index * width,
      y: 0,
      w: width,
      h: height,
      duration: Math.round(1000 / fps),
    })),
  };
}

export function level(tiles: number[]) {
  if (
    !Array.isArray(tiles) ||
    tiles.length !== columns * rows ||
    tiles.some((value) => ![0, 1, 2, 3].includes(value))
  )
    throw new Error("地图必须为 20 × 11 格，仅允许 0–3");
  const spawn = tiles.indexOf(2);
  if (spawn < 0 || spawn !== tiles.lastIndexOf(2)) throw new Error("需要唯一出生点");
  const ports = tiles.flatMap((tile, index) => (tile === 3 ? [index] : []));
  if (ports.length < 2) throw new Error("至少放置两个站点");
  const seen = distances(tiles, spawn);
  if (ports.some((port) => !seen.has(port))) throw new Error("有站点不可达，请打通墙体");
  return { width: columns, height: rows, tileSize: 40, tiles, spawn, ports };
}

function distances(tiles: number[], spawn: number) {
  const seen = new Map([[spawn, 0]]);
  for (const [cell, distance] of seen) {
    for (const neighbor of [cell - columns, cell + columns, cell - 1, cell + 1]) {
      if (
        neighbor < 0 ||
        neighbor >= tiles.length ||
        tiles[neighbor] === 1 ||
        Math.abs((neighbor % columns) - (cell % columns)) > 1
      )
        continue;
      if (!seen.has(neighbor)) seen.set(neighbor, distance + 1);
    }
  }
  return seen;
}

export function routeBudget(map: ReturnType<typeof level>, goal: number, speed: number) {
  let previous = map.spawn,
    steps = 0;
  for (let index = 0; index < goal; index++) {
    const target = map.ports[index % map.ports.length];
    steps += distances(map.tiles, previous).get(target)!;
    previous = target;
  }
  return { steps, seconds: Math.ceil((steps * map.tileSize) / speed) };
}
