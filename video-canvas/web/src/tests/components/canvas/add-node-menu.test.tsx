import { expect, mock, test } from "bun:test";
import { AddNodeMenu } from "@/components/canvas/add-node-menu";
import { installDom } from "@/tests/helpers/dom";

test("点击被远景手势拦截的画布区域仍会关闭添加菜单", async () => {
  const dom = await installDom();
  const close = mock(() => {});
  const { container, unmount } = await dom.mount(
    <>
      <div onPointerDownCapture={(event) => event.stopPropagation()}>画布区域</div>
      <AddNodeMenu
        position={{ x: 40, y: 40 }}
        items={[{ value: "image", label: "图片" }]}
        onClose={close}
        onSelect={() => {}}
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
