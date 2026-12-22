import { useId, useLayoutEffect, useRef } from "react";
import { Background, useStoreApi } from "@xyflow/react";

import {
  BACKGROUND_DOT_MIN_GAP,
  BACKGROUND_DOT_SIZE,
  BACKGROUND_VARIANTS,
} from "@/constants/canvas";
import { GRID_SIZE, type CanvasBackground } from "@/store";

/** 把偏移限制在一个格距内，平移到下一个格子时图案连续。 */
function tileOffset(position: number, gap: number) {
  const remainder = position % gap;
  return remainder > 0 ? remainder - gap : remainder;
}

/** 点阵随视口移动。只有格距变化才更新 SVG 图案，圆点直径始终是屏幕像素。 */
function CanvasDots() {
  const id = useId();
  const store = useStoreApi();
  const layer = useRef<SVGSVGElement>(null);
  const pattern = useRef<SVGPatternElement>(null);

  useLayoutEffect(() => {
    const svg = layer.current;
    const tile = pattern.current;
    if (!svg || !tile) return;
    let gap = 0;
    const update = ([x, y, zoom]: ReturnType<typeof store.getState>["transform"]) => {
      const grid = GRID_SIZE * zoom;
      const multiplier = Math.max(1, BACKGROUND_DOT_MIN_GAP / grid);
      const nextGap = grid * 2 ** Math.ceil(Math.log2(multiplier));
      if (gap !== nextGap) {
        gap = nextGap;
        tile.setAttribute("width", String(gap));
        tile.setAttribute("height", String(gap));
        /** 多绘制一格，补上平移后窗口右侧和底部的空隙。 */
        svg.style.width = svg.style.height = `calc(100% + ${gap}px)`;
      }
      /** 以缩放前的网格为锚，抽稀后保留下来的圆点仍和原格线对齐。 */
      const left = tileOffset(x - grid / 2, gap);
      const top = tileOffset(y - grid / 2, gap);
      svg.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    };
    update(store.getState().transform);
    return store.subscribe((state, previous) => {
      if (state.transform !== previous.transform) update(state.transform);
    });
  }, [store]);

  const radius = BACKGROUND_DOT_SIZE / 2;
  return (
    <div
      aria-hidden="true"
      className="react-flow__background absolute inset-0 overflow-hidden"
      data-testid="rf__background"
    >
      <svg ref={layer} className="absolute top-0 left-0">
        <pattern ref={pattern} id={id} patternUnits="userSpaceOnUse">
          <circle
            cx={radius}
            cy={radius}
            r={radius}
            className="react-flow__background-pattern dots"
          />
        </pattern>
        <rect width="100%" height="100%" fill={`url(#${id})`} />
      </svg>
    </div>
  );
}

export function CanvasBackgroundLayer({ background }: { background: CanvasBackground }) {
  if (background === "none") return null;
  if (background === "dots") return <CanvasDots />;
  return <Background variant={BACKGROUND_VARIANTS[background]} gap={GRID_SIZE} />;
}
