"use client";

import { useCallback, useState } from "react";

// One of a few values, remembered on this device. Read during the first
// render, as useSidebarPreference does: the app shell mounts client-side only.
export function useStoredChoice<T extends string>(key: string, values: readonly T[], fallback: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved && (values as readonly string[]).includes(saved)) return saved as T;
    } catch {
      // Storage disabled: the fallback still works this session.
    }
    return fallback;
  });
  const choose = useCallback(
    (next: T) => {
      setValue(next);
      try {
        localStorage.setItem(key, next);
      } catch {
        // Nothing to persist to.
      }
    },
    [key],
  );
  return [value, choose] as const;
}
