import { test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { GameSelect } from "../../pages/game/game-select";
import { ToolStage } from "@/pages/game/tool-stage";
import { tools } from "@/pages/game/catalog";

test("策划工作区提供可用的策划起点，生成结果和文稿独立显示", () => {
  const render = (ready: boolean) =>
    renderToStaticMarkup(
      <ToolStage
        tool={tools[0]}
        ready={ready}
        loading={false}
        onStart={() => { }}
        manuscript={<textarea aria-label="项目文稿" />}
      >
        候选正文
      </ToolStage>,
    );
  const empty = render(false);
  expect(empty).toContain("核心循环");
  expect(empty).toContain("生成结果");
  expect(empty).toContain("项目文稿");
  expect(empty).not.toContain("<textarea");
  expect(render(true)).toContain("候选正文");
  expect(render(true)).not.toContain("核心循环");
});
import { ComposerSubmit } from "@/components/home/composer-submit";

test("积分独立于圆形提交按钮，余额不足和未报价分别显示", () => {
  const render = (credits: number | null) =>
    renderToStaticMarkup(
      <ComposerSubmit
        label="生成"
        credits={credits}
        costTitle="预计消耗"
        insufficient={credits !== null}
        disabled
        sending={false}
      />,
    );
  const html = render(12);
  expect(html.split("<button")[0]).toContain("12");
  expect(html).toContain("text-destructive");
  expect(html).toContain('aria-label="生成"');
  expect(html).toContain("rounded-full");
  expect(html).toContain("disabled");
  expect(render(null)).toContain("–");
});

test("模型选择器显示可读名称、旋转状态和禁用语义", () => {
  const html = renderToStaticMarkup(
    <GameSelect
      label="生成模型"
      value="abc"
      options={[{ value: "abc", label: "图片模型" }]}
      disabled
      onChange={() => { }}
    />,
  );
  expect(html).toContain("图片模型");
  expect(html).toContain('aria-label="生成模型"');
  expect(html).toContain('aria-expanded="false"');
  expect(html).toContain("rotate-180");
  expect(html).toContain("disabled");
});

test("模型触发器只显示当前选项的标识", () => {
  const html = renderToStaticMarkup(
    <GameSelect
      label="生成模型"
      value="second"
      options={[
        { value: "first", label: "模型一", icon: <span data-logo="first" /> },
        { value: "second", label: "模型二", icon: <span data-logo="second" /> },
      ]}
      onChange={() => { }}
    />,
  );
  expect(html).toContain('data-logo="second"');
  expect(html).not.toContain('data-logo="first"');
});
