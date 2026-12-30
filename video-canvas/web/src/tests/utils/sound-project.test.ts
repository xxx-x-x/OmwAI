import { expect, test } from "bun:test";
import "fake-indexeddb/auto";
import { createTrack, createClipFromSeconds } from "@waveform-playlist/core";
import { projects, snapshot, restoreTracks } from "@/pages/sound/project";
import { encodePcm, normalization } from "@/pages/sound/master";
import { automate } from "@/pages/sound/envelope";

test("音量曲线按原音源插值，重新调整不会累积增益", () => {
  const original = new Float32Array([1, 1, 1, 1, 1]);
  const points = [
    { time: 0, db: 0 },
    { time: 1, db: -12 },
  ];
  const result = automate(original, 4, points);
  expect(result[2]).toBeCloseTo(10 ** (-6 / 20));
  expect(result[4]).toBeCloseTo(10 ** (-12 / 20));
  expect(automate(original, 4, [])[4]).toBe(1);
  expect(original[2]).toBe(1);
});

test("导出按声道交织，保持 24 位符号与浮点精度，标准化限制真峰值", () => {
  const channels = [new Float32Array([0.5]), new Float32Array([-0.5])];
  const pcm = new DataView(encodePcm(channels, 48000, 24));
  expect(pcm.getUint16(34, true)).toBe(24);
  expect(pcm.getUint32(40, true)).toBe(6);
  expect(pcm.getUint8(49)).toBe(192);
  const floats = new DataView(encodePcm(channels, 96000, 32));
  expect(floats.getUint16(20, true)).toBe(3);
  expect(floats.getFloat32(48, true)).toBe(-0.5);
  expect(normalization(-24, -3, -14)).toBe(2);
  expect(normalization(-Infinity, -Infinity, -14)).toBe(0);
});

test("工程按账号隔离，保存音源、混音、历史版本并独立复制", async () => {
  const store = await projects("first");
  const other = await projects("second");
  const audioBuffer = {
    length: 44100,
    sampleRate: 44100,
    duration: 1,
    numberOfChannels: 1,
  } as AudioBuffer;
  const track = createTrack({
    name: "风",
    clips: [createClipFromSeconds({ audioBuffer, start: 2 })],
  });
  const sources = new Map([[audioBuffer, new Blob(["sample"])]]);
  const mix = new Map([[track.id, { volume: 0.4, pan: 0.1, muted: false, soloed: true }]]);
  const data = snapshot([track], mix, sources, () => [], true);
  const first = await store.save("id", "初稿", data, true);
  await store.save("id", "调整", data, false, first.updated);
  expect(await other.list()).toHaveLength(0);
  const saved = await store.read("id");
  expect(saved.history).toHaveLength(1);
  expect(saved.data.tracks[0].volume).toBe(0.4);
  expect(saved.data.tracks[0].soloed).toBe(true);
  const restored = await restoreTracks(saved.data, async (blob) => {
    expect(await blob.text()).toBe("sample");
    return audioBuffer;
  });
  expect(restored.tracks[0].clips[0].start).toBe(2);
  expect(restored.sources.get(audioBuffer)?.size).toBe(6);
  await expect(store.save("id", "过期", data, false, first.updated)).rejects.toThrow();
  await store.save("copy", "副本", saved.data);
  await expect(store.remove("id", first.updated)).rejects.toThrow();
  await store.remove("id", saved.updated);
  expect((await store.list()).map((item) => item.name)).toEqual(["副本"]);
});
