import { expect, test } from "bun:test";
import { ReactFlowProvider, useStoreApi } from "@xyflow/react";
import { useLayoutEffect } from "react";
import { useGpuOverview } from "@/components/canvas-editor/gpu/use-overview";
import { installDom } from "@/tests/helpers/dom";
import type { CanvasEdge, FlowNode } from "@/types";

const nodes: FlowNode[] = Array.from({ length: 200 }, (_, i) => ({
  id: String(i),
  type: "canvas",
  position: { x: i * 600, y: 0 },
  data: { kind: "image", label: "节点" },
}));
const edges: CanvasEdge[] = [];

test("在切换区间保留近景内容，深度缩小时才卸载近景", async () => {
  const dom = await installDom();
  let store: ReturnType<typeof useStoreApi<FlowNode, CanvasEdge>> | undefined;
  let overview: ReturnType<typeof useGpuOverview> | undefined;
  function Probe() {
    const flow = useStoreApi<FlowNode, CanvasEdge>();
    const result = useGpuOverview(true, nodes, edges);
    useLayoutEffect(() => {
      store = flow;
      overview = result;
    }, [flow, result]);
    return null;
  }
  const { unmount } = await dom.mount(
    <ReactFlowProvider>
      <Probe />
    </ReactFlowProvider>,
  );
  const zoom = (value: number) => dom.act(() => store!.setState({ transform: [0, 0, value] }));
  try {
    await zoom(0.24);
    expect(overview!.draw).toBe(true);
    expect(overview!.active).toBe(false);
    await zoom(0.19);
    expect(overview!.active).toBe(false);
    await dom.act(() => overview!.onReady());
    expect(overview!.active).toBe(true);
    expect(overview!.suspendDom).toBe(false);
    await zoom(0.15);
    expect(overview!.suspendDom).toBe(true);
    await zoom(0.19);
    expect(overview!.suspendDom).toBe(false);
    expect(overview!.active).toBe(true);
    await zoom(0.22);
    expect(overview!.active).toBe(false);
    expect(overview!.suspendDom).toBe(false);
  } finally {
    await unmount();
    dom.restore();
  }
});
