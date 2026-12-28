import { test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { SoundShelf } from "@/pages/sound/shelf";

test("音效工具可直接跳转，场景示例不藏在菜单里", () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <SoundShelf disabled={false} onPick={() => { }} />
    </MemoryRouter>,
  );
  for (const href of ["/sound?tool=local", "/sound?tool=trim", "/editing"])
    expect(html).toContain(`href="${href}"`);
  expect(html).toContain("夜雨落在玻璃窗上");
  expect(html).toContain("科幻机械");
  expect(html).not.toContain('role="tablist"');
});
