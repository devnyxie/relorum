"use client";

import { useCallback, useState } from "react";
import { useIsDesktop } from "./use-is-desktop";

const COLLAPSED_KEY = "app:sidebar-collapsed";

// Without a saved choice the sidebar collapses to its rail below this width:
// expanded it takes 256px, which leaves a tablet's content only ~512px.
const AUTO_COLLAPSE_BELOW = 1024;

function initialOpen(): boolean {
  try {
    const saved = localStorage.getItem(COLLAPSED_KEY);
    if (saved !== null) return saved === "0";
  } catch {
    // Private browsing / storage disabled - fall through to the width rule.
  }
  return window.innerWidth >= AUTO_COLLAPSE_BELOW;
}

// Read during the first render: the shell only mounts after auth resolves on
// the client, so there's no server markup to mismatch, and reading in an
// effect would flash the expanded sidebar before collapsing it.
export function useSidebarPreference() {
  const [open, setOpenState] = useState(initialOpen);
  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, next ? "0" : "1");
    } catch {
      // Nothing to persist to - the in-memory state still works this session.
    }
  }, []);
  return [open, setOpen] as const;
}

// Phone width gets the bottom tab bar instead. Unknown (first tick) counts as
// desktop, since most sessions load there.
export function useHasSidebar(): boolean {
  return useIsDesktop() !== false;
}
