import { pcmBuffer } from "@/utils/game";

export function trimWav(
  channels: Float32Array[],
  rate: number,
  start: number,
  end: number,
  fadeIn: number,
  fadeOut: number,
) {
  const first = Math.round(start * rate),
    count = Math.round(end * rate) - first;
  if (
    ![start, end, fadeIn, fadeOut, rate].every(Number.isFinite) ||
    rate <= 0 ||
    start < 0 ||
    count < 1 ||
    fadeIn < 0 ||
    fadeOut < 0 ||
    channels.length < 1 ||
    channels.length > 2 ||
    channels.some((data) => data.length < first + count)
  )
    throw new Error("音频声道或裁剪范围无效");
  const buffer = pcmBuffer(rate, count, channels.length),
    view = new DataView(buffer);
  let offset = 44;
  for (let frame = 0; frame < count; frame++) {
    const gain = Math.min(
      1,
      fadeIn ? frame / (fadeIn * rate) : 1,
      fadeOut ? (count - 1 - frame) / (fadeOut * rate) : 1,
    );
    for (const data of channels) {
      view.setInt16(offset, Math.max(-1, Math.min(1, data[first + frame] * gain)) * 32767, true);
      offset += 2;
    }
  }
  return buffer;
}
