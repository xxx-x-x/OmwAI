import type { NodePositionChange, XYPosition } from "@xyflow/react";
import type { FlowNode } from "@/types";
import type { OverviewItem, OverviewRect, OverviewScene } from "./overview-scene";

/** GPU 绘制的暂存手势，不写入图谱或撤销历史。 */
export type OverviewGesture =
  | {
      type: "move";
      ids: ReadonlySet<string>;
      delta: XYPosition;
      anchors: ReadonlyMap<string, XYPosition>;
    }
  | { type: "marquee"; rect: OverviewRect };

/** 相对父组的位置和起拖时的父组。 */
export type OverviewMoveOrigin = Pick<FlowNode, "position" | "parentId">;

/** 找出正在接收节点的组。和近景一样按节点中心与组的叠放顺序判定。 */
export function overviewDropTargets<T extends OverviewItem>(
  cards: readonly OverviewItem[],
  groups: readonly T[],
  ids: ReadonlySet<string>,
  delta: XYPosition,
): T[] {
  const targets = new Set<T>();
  for (const card of cards) {
    if (!ids.has(card.id)) continue;
    const x = card.x + card.width / 2 + delta.x;
    const y = card.y + card.height / 2 + delta.y;
    const group = groups.findLast(
      (box) => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height,
    );
    if (group) targets.add(group);
  }
  return [...targets];
}

export function overviewDragIds(nodes: FlowNode[], pressedId: string) {
  const pressed = nodes.find((node) => node.id === pressedId);
  const selected = new Set(
    pressed?.selected
      ? nodes.filter((node) => node.selected && !node.hidden).map((node) => node.id)
      : [pressedId],
  );
  for (const node of nodes) {
    if (node.parentId && selected.has(node.parentId)) selected.delete(node.id);
  }
  return selected;
}

/** 只有选中的根节点产生位置变更，组内成员随父节点一起移动。 */
export function overviewMoveChanges(
  nodes: FlowNode[],
  ids: ReadonlySet<string>,
  delta: XYPosition,
  origins?: ReadonlyMap<string, OverviewMoveOrigin>,
): NodePositionChange[] {
  if (delta.x === 0 && delta.y === 0) return [];
  return nodes.flatMap((node) => {
    const origin = origins?.get(node.id);
    if (
      !ids.has(node.id) ||
      node.hidden ||
      (origins && (!origin || origin.parentId !== node.parentId))
    )
      return [];
    const position = origin?.position ?? node.position;
    return [
      {
        id: node.id,
        type: "position",
        position: { x: position.x + delta.x, y: position.y + delta.y },
        dragging: false,
      } satisfies NodePositionChange,
    ];
  });
}

export function overviewMarqueeIds(scene: OverviewScene, rect: OverviewRect) {
  const overlaps = ({ x, y, width, height }: OverviewItem) =>
    x < rect.x + rect.width &&
    x + width > rect.x &&
    y < rect.y + rect.height &&
    y + height > rect.y;
  const contains = ({ x, y, width, height }: OverviewItem) =>
    x >= rect.x &&
    x + width <= rect.x + rect.width &&
    y >= rect.y &&
    y + height <= rect.y + rect.height;
  return new Set(
    [...scene.cards.filter(overlaps), ...scene.groups.filter(contains)].map((item) => item.id),
  );
}

/** 静止的连线保留原几何，同动的连线和节点一起平移，只重画跨两层的线。 */
export function splitOverviewScene(
  scene: OverviewScene,
  ids: ReadonlySet<string>,
  anchors?: ReadonlyMap<string, XYPosition>,
) {
  const isMoving = (item: OverviewItem) =>
    ids.has(item.id) || !!(item.parentId && ids.has(item.parentId));
  const still: OverviewScene = {
    cards: scene.cards.filter((card) => !isMoving(card)),
    groups: scene.groups.filter((group) => !isMoving(group)),
    lines: [],
  };
  const moving: OverviewScene = {
    cards: scene.cards.filter(isMoving).map(anchor),
    groups: scene.groups.filter(isMoving).map(anchor),
    lines: [],
  };
  function anchor<T extends OverviewItem>(item: T): T {
    const position = anchors?.get(item.id);
    return position ? { ...item, ...position } : item;
  }
  const crossing: { line: OverviewScene["lines"][number]; movingSource: boolean }[] = [];
  for (const line of scene.lines) {
    const movingSource = isMoving(line.source);
    const movingTarget = isMoving(line.target);
    const projected = {
      ...line,
      source: movingSource ? anchor(line.source) : line.source,
      target: movingTarget ? anchor(line.target) : line.target,
    };
    if (movingSource && movingTarget) moving.lines.push(projected);
    else if (movingSource || movingTarget) crossing.push({ line: projected, movingSource });
    else still.lines.push(line);
  }
  return { still, moving, crossing };
}
