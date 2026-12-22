import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import { ReactFlowProvider, useReactFlow } from "@xyflow/react";

import type { CanvasGraphDto } from "@/api/canvas/type";
import { MediaLightbox, type LightboxTarget } from "@/components/canvas/media-lightbox";
import { TooltipProvider } from "@/components/ui/tooltip";
import { deserializeGraph } from "@/utils/canvas/canvas-persistence";
import { collectPreviewItems } from "@/utils/canvas/preview-items";
import { CanvasReadOnlyProvider, SharedCanvasProvider } from "@/utils/canvas/read-only";

import { NodePreviewProvider } from "./preview-context";
import { CanvasFlowSurface, CanvasWorkspace } from "./canvas-workspace";
import { NodeExtensionsProvider, type NodeExtensions } from "./extensions";
import { TextNodeEditor, type TextNodeDraft } from "./text-node-editor";
import { useLocateNode } from "./use-focus-node";
import { hitOverviewCard, projectOverviewNodes } from "./gpu/overview-scene";
import { useGpuOverview } from "./gpu/use-overview";
import { estimateCanvasNode } from "./viewport";

const legacyMediaTargets = new Set(["image", "video", "audio", "character"]);
const GpuLayer = lazy(() => import("./gpu/gpu-layer"));

function sharedLayout(graph: CanvasGraphDto): ReturnType<typeof deserializeGraph> {
  const layout = deserializeGraph(graph);
  const singleTarget = new Set(
    layout.nodes.flatMap((node) =>
      node.type === "canvas" && legacyMediaTargets.has(node.data.kind) ? [node.id] : [],
    ),
  );
  return {
    ...layout,
    nodes: layout.nodes.map((node) =>
      node.type === "canvas" ? { ...node, style: { ...node.style, pointerEvents: "auto" } } : node,
    ),
    edges: layout.edges.map((edge) =>
      edge.targetHandle && singleTarget.has(edge.target) ? { ...edge, targetHandle: null } : edge,
    ),
  };
}

export type SharedSceneProps = {
  graph: CanvasGraphDto;
  overlay: (minimap: boolean, setMinimap: (open: boolean) => void) => ReactNode;
  embedded?: boolean;
  /** 协作查看页可启用只读 GPU 远景。 */
  gpuOverview?: boolean;
};

export function SharedCanvasScene(props: SharedSceneProps) {
  return (
    <ReactFlowProvider>
      <SharedSceneContent {...props} />
    </ReactFlowProvider>
  );
}

function SharedSceneContent({ graph, overlay, embedded, gpuOverview }: SharedSceneProps) {
  const layout = useMemo(() => sharedLayout(graph), [graph]);
  const overview = useGpuOverview(gpuOverview, layout.nodes, layout.edges);
  const virtualizeNodes = !!gpuOverview && layout.nodes.length >= 200;
  const { screenToFlowPosition } = useReactFlow();
  const displayNodes = useMemo(() => {
    const nodes = virtualizeNodes ? layout.nodes.map(estimateCanvasNode) : layout.nodes;
    return overview.suspendDom ? projectOverviewNodes(nodes) : nodes;
  }, [layout.nodes, overview.suspendDom, virtualizeNodes]);
  const displayEdges = useMemo(
    () =>
      overview.suspendDom ? layout.edges.map((edge) => ({ ...edge, hidden: true })) : layout.edges,
    [layout.edges, overview.suspendDom],
  );
  const items = useMemo(() => collectPreviewItems(layout.nodes), [layout.nodes]);
  const [preview, setPreview] = useState<LightboxTarget | null>(null);
  const [textDraft, setTextDraft] = useState<TextNodeDraft | null>(null);
  const [minimap, setMinimap] = useState(false);
  const extensions = useMemo<NodeExtensions>(
    () => ({
      readOnly: true,
      openTextEditor: (id, data) => {
        setTextDraft({ id, title: data.label, text: data.text ?? "", editable: false });
      },
    }),
    [],
  );
  const locate = useLocateNode();
  const openPreview = (id: string) => {
    if (items.some((item) => item.id === id)) setPreview({ id, origin: null });
  };

  return (
    <CanvasReadOnlyProvider value>
      <NodeExtensionsProvider value={extensions}>
        <CanvasWorkspace containerClassName={embedded ? "size-full" : undefined}>
          <SharedCanvasProvider value>
            <TooltipProvider delay={400}>
              <NodePreviewProvider value={openPreview}>
                <CanvasFlowSurface
                  minimap={minimap}
                  overviewActive={overview.active}
                  nodes={displayNodes}
                  edges={displayEdges}
                  minZoom={overview.minZoom}
                  onlyRenderVisibleElements={virtualizeNodes}
                  defaultViewport={layout.viewport}
                  fitView={embedded}
                  onNodeDoubleClick={(_event, node) => openPreview(node.id)}
                  onDoubleClick={(event) => {
                    if (
                      !overview.active ||
                      !overview.scene ||
                      !(event.target as Element).closest(".react-flow__pane")
                    )
                      return;
                    const card = hitOverviewCard(
                      overview.scene,
                      screenToFlowPosition(
                        { x: event.clientX, y: event.clientY },
                        { snapToGrid: false },
                      ),
                    );
                    if (card) openPreview(card.id);
                  }}
                  panOnDrag
                  nodesDraggable={false}
                  nodesConnectable={false}
                  edgesReconnectable={false}
                  elementsSelectable={false}
                  disableKeyboardA11y
                  deleteKeyCode={null}
                >
                  {overview.scene && (
                    <Suspense>
                      <GpuLayer
                        scene={overview.scene}
                        active={overview.active}
                        draw={overview.draw}
                        requested={overview.requested}
                        onReady={overview.onReady}
                        onError={overview.onError}
                      />
                    </Suspense>
                  )}
                </CanvasFlowSurface>
                {overlay(minimap, setMinimap)}
                <MediaLightbox
                  items={items}
                  target={preview}
                  onActiveChange={openPreview}
                  onLocate={locate}
                  onClose={() => setPreview(null)}
                />
                {textDraft && (
                  <TextNodeEditor
                    key={textDraft.id}
                    draft={textDraft}
                    editable={false}
                    close={() => setTextDraft(null)}
                  />
                )}
              </NodePreviewProvider>
            </TooltipProvider>
          </SharedCanvasProvider>
        </CanvasWorkspace>
      </NodeExtensionsProvider>
    </CanvasReadOnlyProvider>
  );
}
