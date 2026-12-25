import { DURATION, EASE_OUT_CSS } from "@/lib/motion";

export const flightDuration = (reverse: boolean) =>
  Math.round((reverse ? DURATION.slowExit : DURATION.slow) * 1000);

type Box = Pick<DOMRect, "left" | "top" | "width" | "height">;

export function retreat(box: Box, source: Box) {
  const horizontal = box.left - source.left + (box.width - source.width) / 2;
  const vertical = box.top - source.top + (box.height - source.height) / 2;
  const distance = Math.hypot(horizontal, vertical) || 1;
  const travel = Math.min(60, box.width * 0.18, box.height * 0.22);
  return [(horizontal / distance) * travel, (vertical / distance) * travel] as const;
}

export function cycle(index: number, delta: number, count: number) {
  return (index + delta + count) % count;
}

export function animateGallery(dialog: HTMLDialogElement, id: string, reverse: boolean) {
  const animations: Animation[] = [];
  const duration = flightDuration(reverse);
  function play(node: Element, start: Keyframe, end: Keyframe) {
    animations.push(
      node.animate(reverse ? [end, start] : [start, end], {
        duration,
        easing: EASE_OUT_CSS,
        fill: "both",
      }),
    );
  }
  const cards = Array.from(dialog.parentElement!.querySelectorAll<HTMLElement>("[data-art]"));
  const card = cards.find((element) => element.dataset.art === id);
  const source = card?.querySelector("img");
  const hero = dialog.querySelector<HTMLImageElement>("[data-hero]")!;
  const target = hero.getBoundingClientRect();
  const rect = card?.getBoundingClientRect();
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (
    !reduced &&
    source?.naturalWidth &&
    rect?.width &&
    target.width &&
    target.height &&
    rect.bottom > 0 &&
    rect.top < innerHeight
  ) {
    const fit = Math.min(target.width / source.naturalWidth, target.height / source.naturalHeight);
    const scale =
      (Math.max(rect.width / source.naturalWidth, rect.height / source.naturalHeight) / fit) *
      (reverse ? 1 : source.getBoundingClientRect().width / rect.width);
    const horizontal = rect.left - target.left + (rect.width - target.width) / 2;
    const vertical = rect.top - target.top + (rect.height - target.height) / 2;
    const boxes = cards.map((element) => ({ element, box: element.getBoundingClientRect() }));
    play(
      hero,
      { transform: `translate(${horizontal}px,${vertical}px) scale(${scale})` },
      { transform: "none" },
    );
    for (const { element, box } of boxes) {
      if (box.bottom <= 0 || box.top >= innerHeight) continue;
      if (element === card) {
        play(element, { opacity: 0 }, { opacity: 0 });
        continue;
      }
      const [left, top] = retreat(box, rect);
      play(
        element,
        { transform: "none", opacity: 1 },
        { transform: `translate(${left}px,${top}px) scale(.97)`, opacity: 0 },
      );
    }
    for (const panel of dialog.querySelectorAll<HTMLElement>("[data-panel]")) {
      play(
        panel,
        { opacity: 0, transform: panel.dataset.panel },
        { opacity: 1, transform: "none" },
      );
    }
  } else {
    play(dialog, { opacity: 0 }, { opacity: 1 });
  }
  const cancel = () => animations.forEach((animation) => animation.cancel());
  const finished = Promise.allSettled(animations.map((animation) => animation.finished)).then(
    cancel,
  );
  return { cancel, finished };
}
