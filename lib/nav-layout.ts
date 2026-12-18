"use client";

import { useSyncExternalStore } from "react";

export const NAV_LAYOUT_IDS = ["top-bar", "sidebar"] as const;

export type NavLayoutId = (typeof NAV_LAYOUT_IDS)[number];

export const DEFAULT_NAV_LAYOUT: NavLayoutId = "top-bar";

// legacy: still offered for those used to it, no longer where new work goes.
export type NavLayoutInfo = { id: NavLayoutId; label: string; legacy: boolean };

export const NAV_LAYOUT_INFO: Record<NavLayoutId, NavLayoutInfo> = {
  "top-bar": { id: "top-bar", label: "Top bar", legacy: false },
  sidebar: { id: "sidebar", label: "Sidebar", legacy: true },
};

// A per-screen preference, not an account setting: it lives on the device.
const KEY = "app:nav-layout";
const listeners = new Set<() => void>();

function isNavLayoutId(value: string | null): value is NavLayoutId {
  return NAV_LAYOUT_IDS.includes(value as NavLayoutId);
}

function read(): NavLayoutId {
  try {
    const saved = localStorage.getItem(KEY);
    return isNavLayoutId(saved) ? saved : DEFAULT_NAV_LAYOUT;
  } catch {
    return DEFAULT_NAV_LAYOUT;
  }
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function setNavLayout(id: NavLayoutId) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // Storage disabled - nothing persists, and nothing changes either.
  }
  listeners.forEach((l) => l());
}

export function useNavLayout(): NavLayoutId {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_NAV_LAYOUT);
}
