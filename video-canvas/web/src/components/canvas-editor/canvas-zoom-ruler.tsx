import { useLayoutEffect, useRef } from "react";
import { useStoreApi } from "@xyflow/react";
import { OVERVIEW_ENTER_ZOOM } from "./viewport";

/** 两次缩放之间的最大停顿，超过后收起刻度尺。 */
const IDLE_MS = 700;
const SCALE_MIN = 0.08;
const SCALE_MAX = 2;
const TICKS = Array.from({ length: 46 }, (_, index) => index);

/** 用对数刻度给低倍率留出空间。 */
function rulerPosition(zoom: number) {
  const scale = Math.max(SCALE_MIN, Math.min(SCALE_MAX, zoom));
  return `${(Math.log(scale / SCALE_MIN) / Math.log(SCALE_MAX / SCALE_MIN)) * 100}%`;
}

/** 顶部缩放刻度。视口更新只写这个独立覆盖层，画布组件无需重新渲染。 */
export function CanvasZoomRuler() {
  const store = useStoreApi();
  const ruler = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLDivElement>(null);
  const percentage = useRef<HTMLOutputElement>(null);

  useLayoutEffect(() => {
    const root = ruler.current;
    const handle = indicator.current;
    const label = percentage.current;
    if (!root || !handle || !label) return;
    let idleTimer: number | undefined;
    const unsubscribe = store.subscribe((state, previous) => {
      const zoom = state.transform[2];
      if (zoom === previous.transform[2]) return;
      handle.style.left = rulerPosition(zoom);
      label.textContent = `${Math.round(zoom * 100)}%`;
      root.dataset.visible = "true";
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        root.dataset.visible = "false";
      }, IDLE_MS);
    });
    return () => {
      window.clearTimeout(idleTimer);
      unsubscribe();
    };
  }, [store]);

  const overviewMark = rulerPosition(OVERVIEW_ENTER_ZOOM);
  return (
    <div
      ref={ruler}
      data-zoom-ruler
      data-visible="false"
      aria-hidden="true"
      className="pointer-events-none absolute top-2 left-1/2 z-10 w-[min(19rem,calc(100%-6rem))] -translate-x-1/2 opacity-0 transition-opacity duration-150 data-[visible=true]:opacity-100 motion-reduce:transition-none"
    >
      <div className="border-foreground/25 relative mt-9 flex h-3 items-end justify-between border-b">
        <div className="bg-beam/60 absolute bottom-0 left-0 h-px" style={{ width: overviewMark }} />
        {TICKS.map((tick) => (
          <span
            key={tick}
            className="h-1 w-px bg-current opacity-30 nth-[5n+1]:h-2.5 nth-[5n+1]:opacity-60"
          />
        ))}
        <div
          className="text-beam absolute bottom-0 h-3 w-px bg-current"
          style={{ left: overviewMark }}
        >
          <span className="absolute -top-3 left-1 text-[9px] font-medium">20%</span>
          <span className="absolute top-0 -left-0.5 size-1 rounded-full bg-current" />
        </div>
        <div ref={indicator} className="bg-foreground absolute bottom-0 h-4 w-0.5 rounded-full">
          <output
            ref={percentage}
            className="border-foreground/20 bg-canvas text-foreground absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums"
          />
        </div>
      </div>
    </div>
  );
}
