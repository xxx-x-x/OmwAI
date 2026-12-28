import { expect, test } from "bun:test";
import { parseRules, webPage, engineFiles } from "../../pages/game/export";
import { tools, taskGraph, requestFor } from "../../pages/game/catalog";
test("game tools bind project context without losing the input", () => {
  expect(new Set(tools.map((tool) => tool.title)).size).toBe(15);
  for (const tool of tools) {
    const prompt = requestFor(tool, "demo", "32px");
    expect(prompt).toContain("32px");
    expect(taskGraph(tool, prompt, "test", "node").nodes[0].data.kind).toBe(tool.kind);
  }
});
test("export playable rules without evaluating AI output", () => {
  const rules = parseRules('{"speed":200,"goal":3,"seconds":30,"title":"</script><script>bad()"}');
  expect(() => parseRules("{}")).toThrow();
  expect(() => parseRules(JSON.stringify({ ...rules, goal: 0 }))).toThrow();
  const html = webPage(rules, "phaser-runtime", "license");
  expect(html).not.toContain("<script>bad()");
  expect(html).toContain("Phaser.Game");
  expect(html).toContain("license");
  const files = engineFiles(rules);
  expect(files["delivery.gd"]).toContain("200");
  expect(files["Delivery.cs"]).toContain("200");
  expect(files["DeliveryActor.cpp"]).toContain("200");
});
import { detectGrid, recover, sound } from "../../utils/game";

test("recover exact pixels with independent horizontal and vertical scales", () => {
  const data = new Uint8ClampedArray(12 * 8 * 4);
  for (let row = 0; row < 8; row++)
    for (let column = 0; column < 12; column++)
      data.set(
        [Math.floor(column / 3) * 50, Math.floor(row / 2) * 40, 0, column < 3 ? 0 : 255],
        4 * (row * 12 + column),
      );
  const image = { data, width: 12, height: 8 };
  expect(detectGrid(image)).toEqual([3, 2]);
  const output = recover(image, 3, 2, 0, 0);
  expect(output.width).toBe(4);
  expect(output.height).toBe(4);
  expect(output.data[3]).toBe(0);
  expect([...output.data.slice(-4)]).toEqual([150, 120, 0, 255]);
  expect(() => recover(image, 0, 2, 0, 0)).toThrow();
  data.fill(0);
  expect(detectGrid(image)).toBeNull();
});
test("effect exports mono 44.1 kHz PCM with silent end", () => {
  const wav = sound(880, 220, 0.25, 0);
  expect(new TextDecoder().decode(wav.slice(0, 4))).toBe("RIFF");
  expect(new DataView(wav).getUint32(24, true)).toBe(44100);
  expect(wav.byteLength).toBe(44 + 22050);
  expect(new Int16Array(wav, 44).some((value) => value !== 0)).toBe(true);
  expect(new DataView(wav).getInt16(wav.byteLength - 2, true)).toBe(0);
});
