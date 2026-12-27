"use client";

import { useSyncExternalStore } from "react";

// Tailwind's own "md" breakpoint - the same width the rest of the app's
// responsive classes already key off, so this stays in step with them.
const QUERY = "(min-width: 768px)";

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

// null only on the server and while hydrating, where the width isn't known;
// callers that need a boolean treat it as "not yet known". A page opened
// later gets the answer on its first render, which page motion relies on.
export function useIsDesktop(): boolean | null {
  return useSyncExternalStore<boolean | null>(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => null,
  );
}
