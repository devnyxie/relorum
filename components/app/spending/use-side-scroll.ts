import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useElementWidth } from "@/lib/use-element-width";
import { GRAB, useDragScroll } from "./use-drag-scroll";

export interface SideScroll {
  ref: React.RefObject<HTMLDivElement | null>;
  width: number;
  // Which sides have something out of view.
  more: { left: boolean; right: boolean };
  measure: () => void;
  scrollBy: (px: number) => void;
  dragClass: string | undefined;
}

// A row that scrolls sideways by touch, mouse drag or buttons.
export function useSideScroll({ startAtEnd = false }: { startAtEnd?: boolean } = {}): SideScroll {
  const ref = useRef<HTMLDivElement>(null);
  const width = useElementWidth(ref) ?? 0;
  const measured = width > 0;
  const stopDrag = useDragScroll(ref);
  const [more, setMore] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft < el.scrollWidth - el.clientWidth - 4;
    setMore((was) => (was.left === left && was.right === right ? was : { left, right }));
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (startAtEnd) el?.scrollTo({ left: el.scrollWidth, behavior: "instant" });
  }, [startAtEnd, measured]);
  useEffect(measure, [measure, width]);

  const scrollBy = (px: number) => {
    stopDrag();
    ref.current?.scrollBy({ left: px });
  };

  return { ref, width, more, measure, scrollBy, dragClass: more.left || more.right ? GRAB : undefined };
}
