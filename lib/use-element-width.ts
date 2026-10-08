"use client";

import { useEffect, useState, type RefObject } from "react";

// The element's own width, tracked with ResizeObserver. For layouts that
// depend on the space they actually get (the sidebar takes a share of the
// window), not on the window size. null until first measured.
export function useElementWidth(ref: RefObject<HTMLElement | null>): number | null {
  const [width, setWidth] = useState<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return width;
}
