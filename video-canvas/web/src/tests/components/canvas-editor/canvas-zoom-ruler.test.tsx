import { expect, test } from "bun:test";
import { ReactFlowProvider, useStoreApi } from "@xyflow/react";
import { useLayoutEffect } from "react";
import { CanvasZoomRuler } from "@/components/canvas-editor/canvas-zoom-ruler";
import { installDom } from "@/tests/helpers/dom";

test("视口缩放显示百分比，平移不显示，停止后自动隐藏", async () => {
  const dom = await installDom();
  let store: ReturnType<typeof useStoreApi> | undefined;
  function CaptureStore() {
    const flowStore = useStoreApi();
    useLayoutEffect(() => {
      store = flowStore;
    }, [flowStore]);
    return null;
  }
  const { container, unmount } = await dom.mount(
    <ReactFlowProvider>
      <CaptureStore />
      <CanvasZoomRuler />
    </ReactFlowProvider>,
  );
  try {
    const ruler = container.querySelector("[data-zoom-ruler]")!;
    await dom.act(() => {
      store!.setState({ transform: [12, 24, 1] });
    });
    expect(ruler.getAttribute("data-visible")).toBe("false");
    await dom.act(() => {
      store!.setState({ transform: [12, 24, 0.2] });
    });
    expect(ruler.getAttribute("data-visible")).toBe("true");
    expect(ruler.querySelector("output")?.textContent).toBe("20%");
    await dom.flush(800);
    expect(ruler.getAttribute("data-visible")).toBe("false");
  } finally {
    await unmount();
    dom.restore();
  }
});
