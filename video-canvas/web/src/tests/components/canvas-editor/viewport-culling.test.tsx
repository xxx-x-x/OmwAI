import { expect, test } from "bun:test";
import {
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useStoreApi,
  type Edge,
  type Node,
} from "@xyflow/react";
import { useLayoutEffect } from "react";
import { installDom } from "@/tests/helpers/dom";

test("首屏按保存的视口挂载未测量节点，保留跨屏连线和全览定位", async () => {
  const dom = await installDom();
  const nodes: Node[] = [
    { id: "old-origin", position: { x: 10, y: 10 }, data: {} },
    { id: "saved", position: { x: 800, y: 40 }, data: {} },
    { id: "offscreen", position: { x: 1800, y: 80 }, data: {} },
  ].map((node) => ({ ...node, initialWidth: 40, initialHeight: 32 }));
  const edges: Edge[] = [{ id: "cross", source: "saved", target: "offscreen" }];
  let store: ReturnType<typeof useStoreApi> | undefined;
  let fitView: ReturnType<typeof useReactFlow>["fitView"] | undefined;
  function CaptureStore() {
    const flowStore = useStoreApi();
    const flow = useReactFlow();
    useLayoutEffect(() => {
      store = flowStore;
      fitView = flow.fitView;
    }, [flow, flowStore]);
    return null;
  }
  const { container, unmount } = await dom.mount(
    <ReactFlowProvider initialWidth={320} initialHeight={240} initialNodes={nodes}>
      <CaptureStore />
      <ReactFlow
        defaultViewport={{ x: -720, y: 0, zoom: 1 }}
        defaultNodes={nodes}
        defaultEdges={edges}
        minZoom={0.05}
        onlyRenderVisibleElements
      />
    </ReactFlowProvider>,
  );
  try {
    await dom.act(() => store!.setState({ width: 320, height: 240 }));
    const mountedIds = () =>
      [...container.querySelectorAll(".react-flow__node")].map((node) =>
        node.getAttribute("data-id"),
      );
    expect(mountedIds()).toEqual(["saved"]);
    expect(store!.getState().nodes).toHaveLength(3);
    expect(container.querySelector('[data-testid="rf__edge-cross"]')).not.toBeNull();
    await dom.act(() => store!.setState({ transform: [-1740, 0, 1] }));
    expect(mountedIds()).toEqual(["offscreen"]);
    let fitted = false;
    await dom.act(() => {
      void fitView!({ includeHiddenNodes: true }).then((result) => {
        fitted = result;
      });
    });
    expect(fitted).toBe(true);
    expect(store!.getState().transform[2]).toBeLessThan(0.2);
  } finally {
    await unmount();
    dom.restore();
  }
});

test("近景裁切保留视口边缘的节点和连线，继续平移后回收离得远的元素", async () => {
  const dom = await installDom();
  const nodes: Node[] = [310, 360, 680].map((x, i) => ({
    id: String(i),
    position: { x, y: 80 },
    measured: { width: 40, height: 32 },
    handles: [
      { type: "source", position: Position.Right, x: 40, y: 16 },
      { type: "target", position: Position.Left, x: 0, y: 16 },
    ],
    data: { label: String(i) },
  }));
  const edges: Edge[] = [{ id: "near-edge", source: "0", target: "1" }];
  let store: ReturnType<typeof useStoreApi> | undefined;
  function CaptureStore() {
    const flowStore = useStoreApi();
    useLayoutEffect(() => {
      store = flowStore;
    }, [flowStore]);
    return null;
  }
  const { container, unmount } = await dom.mount(
    <ReactFlowProvider initialWidth={320} initialHeight={240} initialNodes={nodes}>
      <CaptureStore />
      <ReactFlow
        width={320}
        height={240}
        defaultNodes={nodes}
        defaultEdges={edges}
        onlyRenderVisibleElements
      />
    </ReactFlowProvider>,
  );
  try {
    await dom.act(() => store!.setState({ width: 320, height: 240 }));
    const readNode = (id: string) => container.querySelector(`[data-testid="rf__node-${id}"]`);
    const readEdge = () => container.querySelector('[data-testid="rf__edge-near-edge"]');
    const nearNode = readNode("0");
    const nearEdge = readEdge();
    expect(nearNode).not.toBeNull();
    expect(nearEdge).not.toBeNull();
    await dom.act(() => store!.setState({ transform: [40, 0, 1] }));
    expect(readNode("0") === nearNode).toBe(true);
    expect(readEdge() === nearEdge).toBe(true);
    expect(readNode("2")).toBeNull();
    await dom.act(() => store!.setState({ transform: [320, 0, 1] }));
    expect(readNode("0")).toBeNull();
    expect(readEdge()).toBeNull();
  } finally {
    await unmount();
    dom.restore();
  }
});
