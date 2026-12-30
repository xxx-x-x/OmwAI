import { test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { SoundShelf } from "@/pages/sound/shelf";
import { Mixer } from "@/pages/sound/mixer";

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
