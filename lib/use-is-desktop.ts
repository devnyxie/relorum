"use client";

import { useEffect, useState } from "react";

// Tailwind's own "md" breakpoint - the same width the rest of the app's
// responsive classes already key off, so this stays in step with them.
const QUERY = "(min-width: 768px)";

// null until mounted (avoids assuming desktop-or-mobile before we can
// actually check) - callers that need a single boolean should treat null
// as "not yet known" rather than defaulting it themselves, since the item
// detail sheet only ever mounts client-side (via the @modal intercepted
// route) and can afford to wait one tick rather than guess.
export function useIsDesktop(): boolean | null {
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);

  useEffect(() => {
    const mql = window.matchMedia(QUERY);
    setIsDesktop(mql.matches);
    const listener = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mql.addEventListener("change", listener);
    return () => mql.removeEventListener("change", listener);
  }, []);

  return isDesktop;
}
