import type { CanvasGraphDto } from "@/api/canvas/type";
import type { EditorTimeline } from "@/components/timeline-editor/types";
import type { CanvasMedia } from "@/pages/drama/workspace/final/host";

export function mergeMedia(current: CanvasMedia[], incoming: CanvasMedia[]) {
  return [...new Map([...current, ...incoming].map((item) => [item.assetId, item])).values()];
}

export function editingGraph(
  id: string,
  timeline: EditorTimeline,
  media: CanvasMedia[],
): CanvasGraphDto {
  const sources = media.map(({ assetId, kind, url, label }, index) => ({
    id: crypto.randomUUID(),
    type: "canvas" as const,
    position: { x: 40, y: 40 + index * 420 },
    data: { kind, assetId, label, src: url },
  }));
  return {
    nodes: [
      {
        id,
        type: "canvas",
        position: { x: 540, y: 80 },
        data: { kind: "cut", label: "多轨剪辑", timeline },
      },
      ...sources,
    ],
    edges: sources.map((source) => ({ id: crypto.randomUUID(), source: source.id, target: id })),
    viewport: { x: 0, y: 0, zoom: 0.8 },
  };
}
