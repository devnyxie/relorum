import { useState } from "react";
import type { Item } from "./domain";
import type { Page } from "./nav-items";
import { useNavGroupOpen } from "./use-nav-group-open";

export const RECENT_LIMIT = 5;

// Pins list in the order they were made.
export function pinnedItems(items: Item[]): Item[] {
  return items
    .filter((i) => i.pinnedAt !== null)
    .toSorted((a, b) => Date.parse(a.pinnedAt!) - Date.parse(b.pinnedAt!));
}

// Most recently opened first; never-opened items follow in their existing
// (newest-first) order, so a fresh account's list isn't empty.
function byRecency(items: Item[]): Item[] {
  return items.toSorted(
    (a, b) => (b.lastViewedAt ? Date.parse(b.lastViewedAt) : 0) - (a.lastViewedAt ? Date.parse(a.lastViewedAt) : 0),
  );
}

// The recent list as it stood when the visit began. Rows never reorder
// under the cursor mid-visit; only items opened since that weren't already
// listed (or were unpinned since) join, at the top.
export type RecentSnapshot = {
  shown: string[];
  seen: Map<string, { lastViewedAt: string | null; pinned: boolean }>;
};

export function takeRecentSnapshot(items: Item[]): RecentSnapshot {
  return {
    shown: byRecency(items.filter((i) => i.pinnedAt === null))
      .slice(0, RECENT_LIMIT)
      .map((i) => i.id),
    seen: new Map(items.map((i) => [i.id, { lastViewedAt: i.lastViewedAt, pinned: i.pinnedAt !== null }])),
  };
}

export function recentItems(items: Item[], snapshot: RecentSnapshot): Item[] {
  const shown = new Set(snapshot.shown);
  const joined = byRecency(
    items.filter((i) => {
      if (i.pinnedAt !== null || shown.has(i.id)) return false;
      const before = snapshot.seen.get(i.id);
      return !before || before.pinned || (i.lastViewedAt !== null && i.lastViewedAt !== before.lastViewedAt);
    }),
  );
  const byId = new Map(items.map((i) => [i.id, i]));
  const kept = snapshot.shown
    .map((id) => byId.get(id))
    .filter((i): i is Item => i !== undefined && i.pinnedAt === null);
  return [...joined, ...kept].slice(0, RECENT_LIMIT);
}

// The sidebar's Tracked group. Each switch to another section is a fresh
// visit: the recent list re-sorts once, then holds still for the visit.
export function useTrackedGroup(items: Item[], currentPage: Page) {
  const [open, setOpen] = useNavGroupOpen(currentPage, "tracked");
  const [visitPage, setVisitPage] = useState(currentPage);
  const [snapshot, setSnapshot] = useState(() => takeRecentSnapshot(items));
  const [snapshotHasItems, setSnapshotHasItems] = useState(items.length > 0);
  if (currentPage !== visitPage) {
    setVisitPage(currentPage);
    setSnapshot(takeRecentSnapshot(items));
  } else if (!snapshotHasItems && items.length > 0) {
    // Items load after the shell mounts; the visit's snapshot waits for them.
    setSnapshotHasItems(true);
    setSnapshot(takeRecentSnapshot(items));
  }
  return { open, setOpen, pinned: pinnedItems(items), recent: recentItems(items, snapshot) };
}
