import { pcmBuffer } from "@/utils/game";

export function adjustRange(
  range: number[],
  index: number,
  value: number,
  rate: number,
  duration: number,
) {
  const next = [...range];
  const frame = Math.round(value * rate);
  if (index === 0) next[0] = Math.max(0, Math.min(frame, Math.round(next[1] * rate) - 1)) / rate;
  else if (index === 1)
    next[1] =
      Math.min(Math.round(duration * rate), Math.max(frame, Math.round(next[0] * rate) + 1)) / rate;
  else next[index] = Math.max(0, value);
  next[2] = Math.min(next[2], next[1] - next[0]);
  next[3] = Math.min(next[3], next[1] - next[0]);
  return next;
}

export function peakDb(channels: Float32Array[]) {
  let peak = 0;
  for (const samples of channels) {
    for (let index = 0; index < samples.length; index++)
      peak = Math.max(peak, Math.abs(samples[index]));
  }
  return 20 * Math.log10(peak);
}

export function trimWav(
  channels: Float32Array[],
  rate: number,
  start: number,
  end: number,
  fadeIn: number,
  fadeOut: number,
  gainDb = 0,
  reverse = false,
) {
  const amplitude = 10 ** (gainDb / 20);
  const first = Math.round(start * rate),
    count = Math.round(end * rate) - first;
  if (
    ![start, end, fadeIn, fadeOut, rate, gainDb, amplitude].every(Number.isFinite) ||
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
    const sample = first + (reverse ? count - 1 - frame : frame);
    const gain =
      amplitude *
      Math.min(
        1,
        fadeIn ? frame / (fadeIn * rate) : 1,
        fadeOut ? (count - 1 - frame) / (fadeOut * rate) : 1,
      );
    for (const data of channels) {
      view.setInt16(offset, Math.max(-1, Math.min(1, data[sample] * gain)) * 32767, true);
      offset += 2;
    }
  }
  return buffer;
}
