export type Point = { time: number; db: number };
const originals = new WeakMap<AudioBuffer, { source: AudioBuffer; points: Point[] }>();
export function envelope(audio: AudioBuffer) {
  return originals.get(audio) ?? { source: audio, points: [] };
}

export function automate(data: Float32Array, rate: number, points: Point[]) {
  const output = data.slice();
  if (!points.length) return output;
  let next = 0;
  for (let frame = 0; frame < output.length; frame++) {
    const time = frame / rate;
    while (next < points.length && points[next].time < time) next++;
    const left = points[Math.max(0, next - 1)];
    const right = points[Math.min(next, points.length - 1)];
    const portion = right.time === left.time ? 0 : (time - left.time) / (right.time - left.time);
    output[frame] *= 10 ** ((left.db + (right.db - left.db) * portion) / 20);
  }
  return output;
}

export function applyEnvelope(audio: AudioBuffer, points: Point[]) {
  const { source } = envelope(audio);
  if (!points.length) return source;
  const output = new AudioBuffer({
    length: source.length,
    sampleRate: source.sampleRate,
    numberOfChannels: source.numberOfChannels,
  });
  for (let channel = 0; channel < source.numberOfChannels; channel++)
    output.copyToChannel(
      automate(source.getChannelData(channel), source.sampleRate, points),
      channel,
    );
  originals.set(output, { source, points });
  return output;
}
