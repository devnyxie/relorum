import { useEffect, useEffectEvent, useRef } from "react";

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if (overflowY === "auto" || overflowY === "scroll") return p;
  }
  return null;
}

// Calls onReach when the returned sentinel comes within `margin` px of the
// visible part of its scroll container. The container is the root because
// a viewport root ignores rootMargin for content clipped by it.
export function useLoadOnScroll<T extends HTMLElement>(onReach: () => void, enabled: boolean, margin = 800) {
  const ref = useRef<T>(null);
  const reach = useEffectEvent(onReach);

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const observer = new IntersectionObserver(
      (entries) => entries.some((e) => e.isIntersecting) && reach(),
      { root: scrollParent(el), rootMargin: `0px 0px ${margin}px 0px` },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [enabled, margin]);

  return ref;
}
