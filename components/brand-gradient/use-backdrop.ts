"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_BACKDROP, isBackdropKey, type BackdropKey } from "./backdrops";

// Until one backdrop is chosen, development builds can compare them;
// production always shows the default.
export const BACKDROP_SWITCHER_ENABLED = process.env.NODE_ENV !== "production";
const STORAGE_KEY = "relorum-backdrop";

const listeners = new Set<() => void>();

function read(): BackdropKey {
  if (!BACKDROP_SWITCHER_ENABLED) return DEFAULT_BACKDROP;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isBackdropKey(stored) ? stored : DEFAULT_BACKDROP;
  } catch {
    return DEFAULT_BACKDROP;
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

export function setBackdrop(key: BackdropKey) {
  try {
    window.localStorage.setItem(STORAGE_KEY, key);
  } catch {
    // The choice just won't survive a reload.
  }
  listeners.forEach((notify) => notify());
}

export function useBackdrop() {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_BACKDROP);
}
