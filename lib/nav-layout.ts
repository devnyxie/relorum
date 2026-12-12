"use client";

import { useSyncExternalStore } from "react";

export const NAV_LAYOUT_IDS = ["sidebar", "top-bar", "dock", "rail", "drawer", "breadcrumbs"] as const;

export type NavLayoutId = (typeof NAV_LAYOUT_IDS)[number];

export const DEFAULT_NAV_LAYOUT: NavLayoutId = "sidebar";

export type NavLayoutInfo = { id: NavLayoutId; label: string; precedent: string; description: string };

export const NAV_LAYOUT_INFO: Record<NavLayoutId, NavLayoutInfo> = {
  sidebar: {
    id: "sidebar",
    label: "Sidebar",
    precedent: "Notion, Linear, Finder",
    description: "Collapsible left column with nested Tracked and Settings trees. The current default.",
  },
  "top-bar": {
    id: "top-bar",
    label: "Top bar",
    precedent: "GitHub, Stripe, Vercel",
    description: "One full-width header: brand, flat tabs with a sliding underline, search and add on the right.",
  },
  dock: {
    id: "dock",
    label: "Dock",
    precedent: "macOS Dock",
    description: "Floating glass dock at the bottom that magnifies under the pointer. Pinned items live in it like apps.",
  },
  rail: {
    id: "rail",
    label: "Rail + panel",
    precedent: "Slack, Teams, VS Code",
    description: "Slim labelled icon rail; Tracked and Settings open a contextual second column beside it.",
  },
  drawer: {
    id: "drawer",
    label: "Drawer",
    precedent: "Gmail, YouTube, Material",
    description: "Content goes edge to edge. A menu button in each page's header slides the full navigation in.",
  },
  breadcrumbs: {
    id: "breadcrumbs",
    label: "Breadcrumbs",
    precedent: "Vercel, Supabase",
    description: "A slim path bar - Relorum / Tracked / Netflix - where every crumb is a switcher for its siblings.",
  },
};

// A design evaluation, not an account setting: it lives on the device.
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
