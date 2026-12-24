import { expect, mock, spyOn, test } from "bun:test";
import { useEffect } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { ReactFlowProvider, useStoreApi } from "@xyflow/react";

import type { CanvasDetailDto, CanvasGraphDto } from "@/api/canvas/type";
import type { CanvasGraphAdapter } from "@/components/canvas-editor/graph-adapter";
import type { FlowNode } from "@/types";
import { usePersonalGraphAdapter } from "@/hooks/use-personal-graph-adapter";
import { useCreatePersonalCanvas } from "@/hooks/use-create-personal-canvas";
import { installDom } from "@/tests/helpers/dom";
import { waitPendingSave } from "@/utils/canvas/pending-save";
import { ApiError } from "@/utils/requests/request";
import service from "@/utils/requests/service";

test("个人画布裁剪视口外节点，平移后可渲染原先在视口外的节点", async () => {
  const dom = await installDom();
  const get = spyOn(service, "get").mockResolvedValue([]);
  const { Flow } = await import("@/pages/canvas/flow");
  const canvas: CanvasDetailDto = {
    id: "personal-culling",
    title: "个人大画布",
    description: null,
    version: 1,
    graph: {
      nodes: Array.from({ length: 200 }, (_, index) => ({
        id: `node-${index}`,
        type: "canvas",
        position: { x: index * 1000, y: 0 },
        width: 300,
        height: 180,
        handles: [],
        data: { kind: "script", label: `节点 ${index}` },
      })),
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    },
    createdAt: "",
    updatedAt: "",
  };
  let flowStore!: ReturnType<typeof useStoreApi<FlowNode>>;
  function Probe() {
    const store = useStoreApi<FlowNode>();
    useEffect(() => {
      flowStore = store;
    }, [store]);
    return null;
  }
  const view = await dom.mount(
    <MemoryRouter initialEntries={["/canvas/personal-culling"]}>
      <ReactFlowProvider>
        <Flow canvas={canvas} recovery={null} onConflict={() => {}} />
        <Probe />
      </ReactFlowProvider>
    </MemoryRouter>,
  );
  try {
    const rendered = () =>
      Array.from(
        view.container.querySelectorAll<HTMLElement>(".react-flow__node"),
        (node) => node.dataset.id,
      );
    await dom.act(async () =>
      flowStore.setState({ width: 520, height: 320, transform: [0, 0, 1] }),
    );
    expect(rendered()).toEqual(["node-0"]);
    expect(flowStore.getState().nodes).toHaveLength(200);
    await dom.act(async () => flowStore.setState({ transform: [-1000, 0, 1] }));
    expect(rendered()).toEqual(["node-1"]);
  } finally {
    await view.unmount();
    get.mockRestore();
    dom.restore();
  }
}, 15_000);

test("新建命令等当前画布保存成功并合并重复触发", async () => {
  const dom = await installDom();
  const saving = Promise.withResolvers<boolean>();
  const saveNow = mock(async () => true).mockImplementationOnce(() => saving.promise);
  const post = spyOn(service, "post").mockResolvedValue({ id: "new", revision: 1 });
  let createCanvas!: ReturnType<typeof useCreatePersonalCanvas>["createCanvas"];
  function Workspace() {
    const { createCanvas: create } = useCreatePersonalCanvas(saveNow);
    useEffect(() => {
      createCanvas = create;
    }, [create]);
    const location = useLocation();
    return <output>{location.pathname}</output>;
  }
  const view = await dom.mount(
    <MemoryRouter initialEntries={["/canvas/current"]}>
      <Workspace />
    </MemoryRouter>,
  );
  try {
    await dom.act(async () => {
      const first = createCanvas();
      await createCanvas();
      expect(saveNow).toHaveBeenCalledTimes(1);
      expect(post).not.toHaveBeenCalled();
      saving.resolve(false);
      await first;
    });
    expect(view.container.textContent).toBe("/canvas/current");
    await dom.act(async () => createCanvas());
    expect(post).toHaveBeenCalledTimes(1);
    expect(view.container.textContent).toBe("/canvas/new");
  } finally {
    await view.unmount();
    post.mockRestore();
    dom.restore();
  }
});

test("冲突另存保留调用者选中的图谱和标题", async () => {
  const dom = await installDom();
  const canvas: CanvasDetailDto = {
    id: "conflicted",
    title: "原画布",
    description: null,
    version: 1,
    graph: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
    createdAt: "",
    updatedAt: "",
  };
  const draft = { ...canvas.graph, viewport: { x: 20, y: 15, zoom: 2 } };
  const post = spyOn(service, "post").mockResolvedValue({
    id: "copy",
    title: "原画布 副本",
    revision: 1,
  });
  let saveCopy: NonNullable<CanvasGraphAdapter["localSync"]>["saveCopy"] | undefined;
  function Workspace() {
    const save = usePersonalGraphAdapter(canvas, false).localSync?.saveCopy;
    useEffect(() => {
      saveCopy = save;
    }, [save]);
    return null;
  }
  const view = await dom.mount(<Workspace />);
  try {
    expect(await saveCopy?.("原画布 副本", draft)).toMatchObject({
      id: "copy",
      title: "原画布 副本",
    });
    expect(post).toHaveBeenCalledWith("/canvas", { title: "原画布 副本", payload_json: draft });
  } finally {
    await view.unmount();
    post.mockRestore();
    dom.restore();
  }
});

test("个人改名丢失响应时读取确认版本，之后的图谱保存沿用该版本", async () => {
  const dom = await installDom();
  const canvas: CanvasDetailDto = {
    id: "rename-personal",
    title: "原名",
    description: null,
    version: 1,
    graph: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
    createdAt: "",
    updatedAt: "",
  };
  const saves: Array<{ baseVersion: number; graph: CanvasGraphDto }> = [];
  let renameAttempt = 0;
  const api = {
    getCanvas: async () => ({ ...canvas, title: "新名", version: 2 }),
    saveCanvasGraph: async (_id: string, data: { baseVersion: number; graph: CanvasGraphDto }) => {
      saves.push(data);
      return { version: 3, updatedAt: "" };
    },
    updateCanvas: async () => {
      renameAttempt++;
      if (renameAttempt === 1) throw new ApiError("响应丢失", "NETWORK_ERROR", 0);
      return { ...canvas, title: "新名", version: 2 };
    },
  };
  let current: CanvasGraphAdapter | undefined;
  let visible = canvas.graph;
  function Workspace() {
    const adapter = usePersonalGraphAdapter(canvas, false, undefined, api);
    const { connect } = adapter;
    useEffect(() => {
      current = adapter;
    }, [adapter]);
    useEffect(
      () => connect?.({ read: () => visible, render: (next) => (visible = next) }),
      [connect],
    );
    return null;
  }
  try {
    const view = await dom.mount(<Workspace />);
    try {
      await dom.act(async () => {
        expect(await current?.rename?.("新名")).toBe(true);
      });
      expect(current?.getVersion()).toBe(2);
      expect(saves).toHaveLength(0);
      const updated = { ...canvas.graph, viewport: { x: 12, y: 8, zoom: 2 } };
      current?.render(updated);
      expect(current?.read()).toBe(updated);
      await dom.act(async () => {
        current?.changed();
        expect(await current?.flush()).toBe(true);
      });
      expect(saves[0]).toMatchObject({ baseVersion: 2 });
      expect(saves[0]?.graph).toEqual(updated);
      expect(current?.getVersion()).toBe(3);
    } finally {
      await view.unmount();
    }
  } finally {
    dom.restore();
  }
});

test("个人画布卸载时，在途保存完成后仍能补存最后一批编辑", async () => {
  const dom = await installDom();
  const canvas: CanvasDetailDto = {
    id: "exit-save",
    title: "个人画布",
    description: null,
    version: 1,
    graph: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
    createdAt: "",
    updatedAt: "",
  };
  let visible: CanvasGraphDto = canvas.graph;
  const first = Promise.withResolvers<{ revision: number }>();
  const put = spyOn(service, "put")
    .mockImplementationOnce(() => first.promise)
    .mockResolvedValue({ revision: 3 });
  function Editor({ adapter }: { adapter: CanvasGraphAdapter }) {
    const { connect } = adapter;
    useEffect(() => connect?.({ read: () => visible, render: () => {} }), [connect]);
    return (
      <button
        type="button"
        onClick={() => {
          adapter.changed();
          void adapter.flush();
          visible = { ...visible, viewport: { x: 12, y: 0, zoom: 1 } };
          adapter.changed();
        }}
      >
        编辑
      </button>
    );
  }
  function Workspace() {
    return <Editor adapter={usePersonalGraphAdapter(canvas, false)} />;
  }
  try {
    const view = await dom.mount(<Workspace />);
    await dom.click(view.container.querySelector("button"));
    expect(put).toHaveBeenCalledTimes(1);
    await view.unmount();
    first.resolve({ revision: 2 });
    await waitPendingSave(canvas.id);
    expect(put).toHaveBeenCalledTimes(2);
    expect(put.mock.calls[1]?.[1]).toMatchObject({ revision: 2, payload_json: visible });
  } finally {
    put.mockRestore();
    dom.restore();
  }
});
