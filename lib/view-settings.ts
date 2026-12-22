"use client";

import { useCallback, useMemo } from "react";
import { toast } from "sonner";
import { useAuth } from "./auth-context";
import type { Preferences } from "./auth-api";
import type { ItemSort } from "./item-sort";
import { SAVE_TOAST_ID } from "./save";

export type TrackedLayout = "list" | "gallery" | "table";
export type WishlistLayout = "list" | "gallery";

// A view changes on screen as it's picked, so only a failed save speaks up.
function useSaveView() {
  const { changePreferences } = useAuth();
  return useCallback(
    (patch: Partial<Preferences>) => {
      changePreferences(patch).catch(() => toast.error("Couldn't save this view", { id: SAVE_TOAST_ID }));
    },
    [changePreferences],
  );
}

// Pages render only for a signed-in user (RequireAuth), so there is one.
export function useTrackedView() {
  const { tracked_layout: layout, tracked_sort: id, tracked_sort_desc: desc } = useAuth().user!.preferences;
  const sort = useMemo<ItemSort>(() => ({ id, desc }), [id, desc]);
  const save = useSaveView();
  return {
    layout,
    sort,
    setLayout: (next: TrackedLayout) => save({ tracked_layout: next }),
    setSort: (next: ItemSort) => save({ tracked_sort: next.id, tracked_sort_desc: next.desc }),
  };
}

export function useWishlistView() {
  const { wishlist_layout: layout } = useAuth().user!.preferences;
  const save = useSaveView();
  return { layout, setLayout: (next: WishlistLayout) => save({ wishlist_layout: next }) };
}
