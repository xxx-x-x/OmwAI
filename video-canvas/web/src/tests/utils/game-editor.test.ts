import { expect, test } from "bun:test";
import { runInNewContext } from "node:vm";
import { defaults, webPage, parseRules } from "../../pages/game/export";
import {
  paint,
  atlas,
  level,
  sampleMap,
  splitSheet,
  routeBudget,
} from "../../pages/game/editor-model";
test("玩法白名单和四向路径计时", () => {
  expect(parseRules(JSON.stringify(defaults)).mode).toBe("delivery");
  expect(parseRules(JSON.stringify({ ...defaults, mode: "collect" })).mode).toBe("collect");
  expect(() => parseRules(JSON.stringify({ ...defaults, mode: "eval" }))).toThrow();
  expect(routeBudget(level(sampleMap), 2, 40)).toEqual({ steps: 20, seconds: 20 });
});
test("试玩从关卡出生点出发，长帧也不穿过墙壁", () => {
  const tiles = sampleMap.slice();
  tiles[103] = 1;
  const html = webPage(defaults, "", "", "data:image/png;base64,AA", undefined, {
    tiles,
    animation: { width: 8, height: 8, count: 2, fps: 8 },
  });
  const code = html.split("<script>")[2].split("</script>")[0];
  const actual = runInNewContext(
    code +
    `
let click;
const object=()=>({setDepth(){return this},setPosition(x,y){this.x=x;this.y=y;return this},setStrokeStyle(){return this},setText(){}});
const scene={add:{circle:object,triangle:object,text:object,rectangle:object},input:{on(event,handler){click=handler}},time:{now:0}};
create.call(scene);click({x:700,y:220});update.call(scene,1000,1000);[ship.x,ship.y,spec.animation.fps]`,
    {
      document: {},
      Image: class { },
      Phaser: {
        Game: class { },
        Math: {
          Distance: {
            Between: (x1: number, y1: number, x2: number, y2: number) =>
              Math.hypot(x1 - x2, y1 - y2),
          },
        },
      },
    },
  );
  expect(actual[0]).toBeLessThan(120);
  expect(actual[1]).toBe(220);
  expect(actual[2]).toBe(8);
});

test("连续笔画保留原始帧，擦除允许透明值", () => {
  const original = Array(16).fill(0);
  const painted = paint(original, 4, 0, 15, 123);
  expect(painted.filter(Boolean)).toHaveLength(4);
  expect(original.every((value) => value === 0)).toBe(true);
  expect(paint(painted, 4, 5, 5, 0)[5]).toBe(0);
});
test("精灵表逐行切分，导出帧坐标和时长一致", () => {
  const frames = splitSheet([1, 2, 5, 6, 3, 4, 7, 8], 4, 2, 2, 1);
  expect(frames).toEqual([
    [1, 2, 3, 4],
    [5, 6, 7, 8],
  ]);
  expect(atlas(2, 2, 2, 10).frames[1]).toEqual({ x: 2, y: 0, w: 2, h: 2, duration: 100 });
  expect(() => splitSheet([1, 2, 3], 3, 1, 2, 1)).toThrow();
});
test("关卡拒绝孤立站点、重叠出生点和未知瓦片", () => {
  expect(level(sampleMap).ports.length).toBeGreaterThan(1);
  expect(() => level(sampleMap.map((cell) => (cell === 0 ? 1 : cell)))).toThrow();
  expect(() => level(sampleMap.map((cell) => (cell === 3 ? 2 : cell)))).toThrow();
  expect(() => level([99, ...sampleMap.slice(1)])).toThrow();
});
