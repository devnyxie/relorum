import { useState } from "react";
import type { CategorySlice } from "@/lib/category-breakdown";

// Hover previews a category, a tap pins it; tapping it again lets go.
export function useCategoryFocus(slices: CategorySlice[]) {
  const [pinned, setPinned] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const focusKey = hovered ?? pinned;
  return {
    focused: slices.find((s) => s.key === focusKey) ?? null,
    isDimmed: (key: string) => focusKey !== null && focusKey !== key,
    toggle: (key: string) => setPinned((current) => (current === key ? null : key)),
    hover: setHovered,
  };
}
