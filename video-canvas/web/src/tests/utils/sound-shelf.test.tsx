import { test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { SoundShelf } from "@/pages/sound/shelf";
import { Mixer } from "@/pages/sound/mixer";
import { filterSounds } from "@/pages/sound/library";
import type { LibraryItemDto } from "@/api/asset-library/type";

test("素材筛选匹配库内名称、文件名、文件夹和收藏，并排除非音频", () => {
  const item = {
    id: "a",
    folderId: "rain",
    name: "雨声",
    asset: { kind: "audio", fileName: "Rain.WAV", id: "1", url: "/one" },
  } as LibraryItemDto;
  const items = [
    item,
    { ...item, id: "b", folderId: null, asset: { ...item.asset, id: "2" } },
    { ...item, id: "c", asset: { ...item.asset, kind: "video" as const } },
  ];
  expect(filterSounds(items, " 雨 ", "rain", null)).toEqual([item]);
  expect(filterSounds(items, "rain.wav", "", new Set(["1"]))).toEqual([item]);
  expect(filterSounds(items, "", "", new Set())).toHaveLength(0);
  expect(filterSounds(items, "", "", null)).toHaveLength(2);
});

test("官方多轨编辑器挂载播放、效果、频谱和导出控件", async () => {
  const { default: Multitrack } = await import("@/pages/sound/multitrack");
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <Multitrack />
    </MemoryRouter>,
  );
  for (const label of [
    "添加音轨",
    "智能吸附",
    "主输出效果链",
    "主输出实时频谱",
    "导出音频",
    "播放",
    "放大时间线",
    "sound-licenses.txt",
  ])
    expect(html).toContain(label);
  expect(html).not.toContain('aria-label="导出格式"');
  expect(html).not.toContain('aria-label="Play"');
});

test("双声道声音设计提供独立波形、旁通对比和 WAV 导出", () => {
  const audio = {
    duration: 1,
    numberOfChannels: 2,
    sampleRate: 44100,
    getChannelData: () => new Float32Array(20),
  } as AudioBuffer;
  const html = renderToStaticMarkup(<Mixer active audio={audio} name="test.wav" />);
  for (const label of ["左声道波形", "右声道波形", "三段均衡", "旁通对比", "渲染 WAV"])
    expect(html).toContain(label);
});

test("音效工具可直接跳转，场景示例不藏在菜单里", () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <SoundShelf disabled={false} onPick={() => { }} />
    </MemoryRouter>,
  );
  for (const href of [
    "/sound?tool=local",
    "/sound?tool=trim",
    "/sound?tool=multitrack",
    "/editing",
  ])
    expect(html).toContain(`href="${href}"`);
  expect(html).toContain("夜雨落在玻璃窗上");
  expect(html).toContain("声音设计");
  expect(html).toContain("科幻机械");
  expect(html).not.toContain('role="tablist"');
});
