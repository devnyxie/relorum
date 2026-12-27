// Scrolling a page while something is dragged near its edge.

const EDGE = 90;
const PX_PER_MS = 0.9;

export function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let up = el.parentElement; up; up = up.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(up).overflowY) && up.scrollHeight > up.clientHeight) return up;
  }
  return null;
}

// Faster the closer the finger is to an edge.
export function pullAtEdge(scroller: HTMLElement, y: number, ms: number) {
  const { top, bottom } = scroller.getBoundingClientRect();
  const pull = (distance: number) => Math.min(1, Math.max(0, 1 - distance / EDGE));
  scroller.scrollTop += Math.round((pull(bottom - y) - pull(y - top)) * PX_PER_MS * Math.min(ms, 50));
}
