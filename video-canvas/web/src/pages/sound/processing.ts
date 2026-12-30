import { peakDb, trimWav } from "./trim";

export const bands = [
  { label: "低频", frequency: 120, type: "lowshelf" },
  { label: "中频", frequency: 1000, type: "peaking" },
  { label: "高频", frequency: 8000, type: "highshelf" },
] as const;

export function selection(audio: AudioBuffer, range: number[], reverse: boolean) {
  const [start, end, fadeIn, fadeOut] = range;
  const rate = audio.sampleRate;
  const first = Math.round(start * rate);
  const length = Math.round(end * rate) - first;
  if (!reverse && !fadeIn && !fadeOut && first === 0 && length === audio.length) return audio;
  const clip = new AudioBuffer({
    sampleRate: rate,
    length,
    numberOfChannels: audio.numberOfChannels,
  });
  for (let channel = 0; channel < audio.numberOfChannels; channel++) {
    const output = clip.getChannelData(channel);
    output.set(audio.getChannelData(channel).subarray(first, first + length));
    if (reverse) output.reverse();
    if (!fadeIn && !fadeOut) continue;
    for (let frame = 0; frame < length; frame++) {
      output[frame] *= Math.min(
        1,
        fadeIn ? frame / (fadeIn * rate) : 1,
        fadeOut ? (length - 1 - frame) / (fadeOut * rate) : 1,
      );
    }
  }
  return clip;
}

export function connectMix(context: BaseAudioContext, clip: AudioBuffer, levels: number[]) {
  const player = context.createBufferSource();
  player.buffer = clip;
  const filters = bands.map(({ type, frequency }, index) => {
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.gain.value = levels[index];
    return filter;
  });
  const volume = context.createGain();
  volume.gain.value = 10 ** (levels[3] / 20);
  player
    .connect(filters[0])
    .connect(filters[1])
    .connect(filters[2])
    .connect(volume)
    .connect(context.destination);
  function update(next: number[]) {
    filters.forEach((filter, index) =>
      filter.gain.setTargetAtTime(next[index], context.currentTime, 0.01),
    );
    volume.gain.setTargetAtTime(10 ** (next[3] / 20), context.currentTime, 0.01);
  }
  return { player, update };
}

export async function mixdown(clip: AudioBuffer, levels: number[]) {
  const context = new OfflineAudioContext(clip.numberOfChannels, clip.length, clip.sampleRate);
  connectMix(context, clip, levels).player.start();
  const mixed = await context.startRendering();
  const channels = Array.from({ length: mixed.numberOfChannels }, (_, index) =>
    mixed.getChannelData(index),
  );
  return {
    peak: peakDb(channels),
    wav: trimWav(channels, mixed.sampleRate, 0, mixed.duration, 0, 0),
  };
}
