import { pcmBuffer } from "@/utils/game";

export function encodePcm(channels: Float32Array[], rate: number, depth: 16 | 24 | 32) {
  const count = channels[0].length;
  const buffer = pcmBuffer(rate, count, channels.length, depth);
  const view = new DataView(buffer);
  let offset = 44;
  for (let frame = 0; frame < count; frame++)
    for (const channel of channels) {
      const sample = channel[frame];
      if (depth === 32) view.setFloat32(offset, sample, true);
      else {
        const scale = 2 ** (depth - 1);
        const value = Math.min(scale - 1, Math.max(-scale, Math.round(sample * scale)));
        view.setInt16(offset, value, true);
        if (depth === 24) view.setUint8(offset + 2, value >> 16);
      }
      offset += depth / 8;
    }
  return buffer;
}

export function normalization(lufs: number, peak: number, target: number) {
  return Number.isFinite(lufs) && Number.isFinite(peak) ? Math.min(target - lufs, -1 - peak) : 0;
}

export async function master(
  buffer: AudioBuffer,
  start: number,
  end: number,
  rate: number,
  target: number,
  fade: number,
) {
  const length = Math.round((end - start) * rate);
  if (length < 1 || length > rate * 1800) throw new Error("导出范围须在 30 分钟以内");
  const context = new OfflineAudioContext(buffer.numberOfChannels, length, rate);
  const player = context.createBufferSource();
  player.buffer = buffer;
  player.connect(context.destination);
  player.start(0, start);
  const audio = await context.startRendering();
  const channels = Array.from({ length: audio.numberOfChannels }, (_, index) =>
    audio.getChannelData(index),
  );
  const frames = Math.min(Math.floor(length / 2), Math.round(fade * rate));
  for (const channel of channels)
    for (let index = 0; index < frames; index++) {
      channel[index] *= index / frames;
      channel[length - index - 1] *= index / frames;
    }
  const meter = await import("ebur128-wasm");
  const [left, right] = channels;
  const peak = Math.max(...channels.map((channel) => meter.ebur128_true_peak_mono(rate, channel)));
  const lufs =
    audio.duration < 0.4
      ? -Infinity
      : right
        ? meter.ebur128_integrated_stereo(rate, left, right)
        : meter.ebur128_integrated_mono(rate, left);
  const gain = target ? normalization(lufs, peak, target) : 0;
  const factor = 10 ** (gain / 20);
  if (gain)
    for (const channel of channels)
      for (let index = 0; index < channel.length; index++) channel[index] *= factor;
  return { audio, channels, peak: peak + gain, lufs: lufs + gain };
}

const formats = { webm: "opus", ogg: "opus", m4a: "aac", mp3: "mp3", flac: "flac" } as const;
type Format = keyof typeof formats;
export async function availableFormats(rate: number) {
  const { canEncodeAudio } = await import("mediabunny");
  const entries = Object.keys(formats) as Format[];
  const supported = await Promise.all(
    entries.map((key) =>
      canEncodeAudio(formats[key], {
        sampleRate: rate,
        numberOfChannels: 2,
        bitrate: 128000,
      }).catch(() => false),
    ),
  );
  return entries.filter((_, index) => supported[index]);
}
export async function compress(audio: AudioBuffer, key: Format, signal: AbortSignal) {
  const library = await import("mediabunny");
  const FormatClass = {
    webm: library.WebMOutputFormat,
    ogg: library.OggOutputFormat,
    m4a: library.Mp4OutputFormat,
    mp3: library.Mp3OutputFormat,
    flac: library.FlacOutputFormat,
  }[key];
  const output = new library.Output({
    format: new FormatClass(),
    target: new library.BufferTarget(),
  });
  const source = new library.AudioBufferSource({ codec: formats[key], bitrate: 128000 });
  output.addAudioTrack(source);
  await output.start();
  try {
    for (let start = 0; start < audio.length; start += audio.sampleRate) {
      signal.throwIfAborted();
      const length = Math.min(audio.sampleRate, audio.length - start);
      const part = new AudioBuffer({
        sampleRate: audio.sampleRate,
        numberOfChannels: audio.numberOfChannels,
        length,
      });
      for (let channel = 0; channel < audio.numberOfChannels; channel++)
        part
          .getChannelData(channel)
          .set(audio.getChannelData(channel).subarray(start, start + length));
      await source.add(part);
    }
    await output.finalize();
  } catch (error) {
    await output.cancel();
    throw error;
  }
  if (!output.target.buffer?.byteLength) throw new Error("编码结果为空");
  return new Blob([output.target.buffer], { type: await output.getMimeType() });
}

export async function decodeSource(blob: Blob, decoder: OfflineAudioContext) {
  try {
    return await decoder.decodeAudioData(await blob.arrayBuffer());
  } catch {
    const { Input, ALL_FORMATS, BlobSource, AudioBufferSink } = await import("mediabunny");
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    try {
      const track = await input.getPrimaryAudioTrack();
      if (!track) throw new Error("缺少音轨");
      const parts: AudioBuffer[] = [];
      let length = 0;
      for await (const { buffer } of new AudioBufferSink(track).buffers()) {
        length += buffer.length;
        if (buffer.numberOfChannels > 2 || length > 300 * buffer.sampleRate)
          throw new Error("音源超限");
        parts.push(buffer);
      }
      const first = parts[0];
      if (!first) throw new Error("解码结果为空");
      const joined = new AudioBuffer({
        length,
        numberOfChannels: first.numberOfChannels,
        sampleRate: first.sampleRate,
      });
      let offset = 0;
      for (const part of parts) {
        for (let index = 0; index < first.numberOfChannels; index++)
          joined.getChannelData(index).set(part.getChannelData(index), offset);
        offset += part.length;
      }
      return joined;
    } finally {
      input.dispose();
    }
  }
}
