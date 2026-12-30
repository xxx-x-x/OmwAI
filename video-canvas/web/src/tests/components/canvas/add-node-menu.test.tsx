import { expect, mock, test } from "bun:test";
import { AddNodeMenu, canvasEditItems } from "@/components/canvas/add-node-menu";
import { installDom } from "@/tests/helpers/dom";

test("右键菜单无选区时仅允许粘贴，有选区时可复制和删除", () => {
  expect(canvasEditItems(false).map((item) => [item.label, !!item.disabled])).toEqual([
    ["复制", true],
    ["粘贴", false],
    ["删除", true],
  ]);
  expect(canvasEditItems(true).every((item) => !item.disabled)).toBe(true);
});

test("点击被远景手势拦截的画布区域仍会关闭添加菜单", async () => {
  const dom = await installDom();
  const close = mock(() => { });
  const { container, unmount } = await dom.mount(
    <>
      <div onPointerDownCapture={(event) => event.stopPropagation()}>画布区域</div>
      <AddNodeMenu
        position={{ x: 40, y: 40 }}
        items={[{ value: "image", label: "图片" }]}
        onClose={close}
        onSelect={() => { }}
      />
    </>,
  );
  try {
    await dom.act(() => {
      const menu = document.querySelector('[role="menu"]')!;
      expect(menu).not.toBeNull();
      menu.dispatchEvent(new dom.win.PointerEvent("pointerdown", { bubbles: true }));
    });
    expect(close).not.toHaveBeenCalled();
    await dom.act(() => {
      container.firstElementChild!.dispatchEvent(
        new dom.win.PointerEvent("pointerdown", { bubbles: true }),
      );
    });
    expect(close).toHaveBeenCalled();
  } finally {
    await unmount();
    dom.restore();
  }
});
