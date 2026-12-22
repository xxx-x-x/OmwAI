import { expect, test } from "bun:test";
import { ReactFlowProvider, useStoreApi } from "@xyflow/react";
import { Profiler, useLayoutEffect } from "react";
import { installDom } from "@/tests/helpers/dom";

test("平移点阵只移动背景层，缩放更新点距且圆点大小固定", async () => {
  const dom = await installDom();
  const { CanvasBackgroundLayer } = await import("@/components/canvas/canvas-background");
  let store: ReturnType<typeof useStoreApi> | undefined;
  let commits = 0;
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
      <Profiler id="background" onRender={() => commits++}>
        <CanvasBackgroundLayer background="dots" />
      </Profiler>
    </ReactFlowProvider>,
  );
  try {
    const pattern = container.querySelector("pattern")!;
    const layer = pattern.closest("svg")!;
    const initialTransform = layer.style.transform;
    const initialCommits = commits;
    await dom.act(() => {
      store!.setState({ transform: [16, -17, 1] });
    });
    expect(commits).toBe(initialCommits);
    expect(layer.style.transform).not.toBe(initialTransform);
    expect(pattern.getAttribute("width")).toBe("20");
    await dom.act(() => {
      store!.setState({ transform: [16, -17, 0.2] });
    });
    expect(commits).toBe(initialCommits);
    expect(pattern.getAttribute("width")).toBe("16");
    expect(pattern.querySelector("circle")?.getAttribute("r")).toBe("1");
  } finally {
    await unmount();
    dom.restore();
  }
});
