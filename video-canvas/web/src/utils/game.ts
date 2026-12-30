type Raster = Pick<ImageData, "data" | "width" | "height">;

function spacing({ data, width, height }: Raster, vertical: boolean) {
  const size = vertical ? height : width;
  const depth = vertical ? width : height;
  const edges = new Float64Array(size);
  let total = 0;
  for (let scan = 0; scan < depth; scan += Math.ceil(depth / 128)) {
    for (let pos = 1; pos < size; pos++) {
      const index = 4 * (vertical ? pos * width + scan : scan * width + pos);
      const prev = index - 4 * (vertical ? width : 1);
      const delta =
        Math.abs(data[index + 3] - data[prev + 3]) +
        (Math.min(data[index + 3], data[prev + 3]) / 255) *
          (Math.abs(data[index] - data[prev]) +
            Math.abs(data[index + 1] - data[prev + 1]) +
            Math.abs(data[index + 2] - data[prev + 2]));
      if (delta > 16) {
        edges[pos] += delta;
        total += delta;
      }
    }
  }
  if (!total) return 0;
  for (let stride = Math.min(128, Math.floor(size / 3)); stride >= 2; stride--) {
    let aligned = 0,
      lines = 0;
    for (let pos = stride; pos < size; pos += stride) {
      aligned += edges[pos];
      if (edges[pos]) lines++;
    }
    if (lines >= 2 && aligned > total * 0.85) return stride;
  }
  return 0;
}
export function detectGrid(image: Raster) {
  const horizontal = spacing(image, false),
    vertical = spacing(image, true);
  return horizontal && vertical ? [horizontal, vertical] : null;
}

export function recover(image: Raster, stepX: number, stepY: number, left: number, top: number) {
  const width = Math.floor((image.width - left) / stepX),
    height = Math.floor((image.height - top) / stepY);
  if (
    ![stepX, stepY, left, top].every(Number.isInteger) ||
    Math.min(stepX, stepY, width, height) < 1 ||
    Math.min(left, top) < 0
  )
    throw new Error("网格超出图像范围");
  const data = new Uint8ClampedArray(width * height * 4);
  const pixels = new Uint32Array(
    image.data.buffer,
    image.data.byteOffset,
    image.width * image.height,
  );
  const out = new Uint32Array(data.buffer);
  const counts = new Map<number, number>();
  for (let row = 0; row < height; row++)
    for (let column = 0; column < width; column++) {
      counts.clear();
      let maximum = 0;
      for (let dy = 0; dy < stepY; dy++)
        for (let dx = 0; dx < stepX; dx++) {
          const index = (top + row * stepY + dy) * image.width + left + column * stepX + dx;
          const color = image.data[index * 4 + 3] ? pixels[index] : 0;
          const count = (counts.get(color) ?? 0) + 1;
          counts.set(color, count);
          if (count > maximum) {
            maximum = count;
            out[row * width + column] = color;
          }
        }
    }
  return { width, height, data };
}

export function pcmBuffer(rate: number, count: number, channels: number, depth: 16 | 24 | 32 = 16) {
  const stride = (channels * depth) / 8;
  const buffer = new ArrayBuffer(44 + count * stride + ((count * stride) % 2)),
    view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  for (const [offset, label] of [
    [0, "RIFF"],
    [8, "WAVEfmt "],
    [36, "data"],
  ] as const)
    bytes.set(new TextEncoder().encode(label), offset);
  for (const [offset, value] of [
    [4, buffer.byteLength - 8],
    [16, 16],
    [24, rate],
    [28, rate * stride],
    [40, count * stride],
  ])
    view.setUint32(offset, value, true);
  for (const [offset, value] of [
    [20, depth === 32 ? 3 : 1],
    [22, channels],
    [32, stride],
    [34, depth],
  ])
    view.setUint16(offset, value, true);
  return buffer;
}

export function sound(start: number, end: number, duration: number, noise: number) {
  const rate = 44100,
    count = Math.round(rate * duration);
  const buffer = pcmBuffer(rate, count, 1),
    view = new DataView(buffer);
  let phase = 0;
  for (let index = 0; index < count; index++) {
    const progress = index / (count - 1);
    phase += (2 * Math.PI * (start + (end - start) * progress)) / rate;
    const wave = Math.sin(phase) * (1 - noise) + (Math.random() * 2 - 1) * noise;
    view.setInt16(
      44 + index * 2,
      wave * 24000 * Math.min(1, index / 120) * (1 - progress) ** 2,
      true,
    );
  }
  return buffer;
}
