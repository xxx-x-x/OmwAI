import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { useStore, useStoreApi } from "@xyflow/react";
import type { CanvasEdge, FlowNode } from "@/types";
import { createOverviewScene, nextOverviewDetail, overviewMinimumZoom } from "./overview-scene";

/** 首次缩小时给 WebGL 留出准备帧。 */
const GPU_PREPARE_ZOOM = 0.25;
/** 深远景回收 DOM，接近切换区间时提前挂载当前视口。 */
const DOM_PREPARE_ZOOM = 0.18;
const DOM_SUSPEND_ZOOM = 0.16;

function subscribeToZoomBand(
  store: ReturnType<typeof useStoreApi<FlowNode, CanvasEdge>>,
  enabled: boolean,
) {
  let phase: "near" | "prepare" | "overview" | "deep" = "near";
  function updatePhase() {
    const zoom = store.getState().transform[2];
    if (nextOverviewDetail(phase === "overview" || phase === "deep", zoom)) {
      const limit = phase === "deep" ? DOM_PREPARE_ZOOM : DOM_SUSPEND_ZOOM;
      return zoom < limit ? "deep" : "overview";
    }
    return zoom <= GPU_PREPARE_ZOOM ? "prepare" : "near";
  }
  if (enabled) phase = updatePhase();
  return {
    read: () => phase,
    subscribe: (notify: () => void) => {
      if (!enabled) return () => {};
      const update = () => {
        const next = updatePhase();
        if (next === phase) return;
        phase = next;
        notify();
      };
      const unsubscribe = store.subscribe((next, previous) => {
        if (next.transform[2] !== previous.transform[2]) update();
      });
      update();
      return unsubscribe;
    },
  };
}

/** 缩放只在跨过滞回区间时触发组件更新，GPU 首帧就绪前保持 DOM。 */
export function useGpuOverview(
  gpuOverview: boolean | undefined,
  nodes: FlowNode[],
  edges: CanvasEdge[],
) {
  const store = useStoreApi<FlowNode, CanvasEdge>();
  const enabled = !!gpuOverview && nodes.length >= 200;
  const zoomBand = useMemo(() => subscribeToZoomBand(store, enabled), [enabled, store]);
  const phase = useSyncExternalStore(zoomBand.subscribe, zoomBand.read, zoomBand.read);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const available = enabled && status !== "failed";
  const requested = available && (phase === "overview" || phase === "deep");
  const active = requested && status === "ready";
  /** 提前准备 GPU 上下文，并在缩放回近景后保留。 */
  const mount = !!gpuOverview && (available || status === "ready");
  const width = useStore((state) => (available ? state.width : 0));
  const height = useStore((state) => (available ? state.height : 0));

  const scene = useMemo(
    () => (mount ? createOverviewScene(nodes, edges) : undefined),
    [edges, mount, nodes],
  );
  const bounds = useMemo(() => {
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (const rect of [...(scene?.cards ?? []), ...(scene?.groups ?? [])]) {
      left = Math.min(left, rect.x);
      right = Math.max(right, rect.x + rect.width);
      top = Math.min(top, rect.y);
      bottom = Math.max(bottom, rect.y + rect.height);
    }
    return { width: right - left, height: bottom - top };
  }, [scene]);

  const onReady = useCallback(() => setStatus("ready"), []);
  const onError = useCallback(() => setStatus("failed"), []);

  return {
    scene,
    active,
    requested,
    draw: requested || (available && phase === "prepare" && status === "loading"),
    suspendDom: active && phase === "deep",
    minZoom: available ? overviewMinimumZoom(bounds, { width, height }) : undefined,
    onReady,
    onError,
  };
}
