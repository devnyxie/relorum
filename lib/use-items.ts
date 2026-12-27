"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { matchesTagFilter, toISO, type Item, type Tag } from "./domain";
import { useAuth } from "./auth-context";
import type { IconSelection } from "./icon-selection";
import {
  addStockPurchase as apiAddStockPurchase,
  addItemRule as apiAddItemRule,
  answerItemQuestion as apiAnswerItemQuestion,
  updateItemRule as apiUpdateItemRule,
  assignItemCharges as apiAssignItemCharges,
  removeItemRule as apiRemoveItemRule,
  createItem as apiCreateItem,
  bulkDeleteItems as apiBulkDeleteItems,
  deleteItem as apiDeleteItem,
  deleteItemEvent as apiDeleteItemEvent,
  extendItemInterval as apiExtendItemInterval,
  logItemEvent as apiLogItemEvent,
  setItemIcon as apiSetItemIcon,
  itemPhotos,
  setItemTags as apiSetItemTags,
  adjustStockCount as apiAdjustStockCount,
  updateItem as apiUpdateItem,
  updateItemEvent as apiUpdateItemEvent,
  getItems,
  markItemViewed,
  setItemPinned as apiSetItemPinned,
  endItem as apiEndItem,
  changeItemEnding as apiChangeItemEnding,
  removeItemEnding as apiRemoveItemEnding,
  resumeItem as apiResumeItem,
  type EndingInput,
  type CreateItemDraft,
  type RuleEdit,
  type RuleSource,
} from "./items-api";

// The standalone /tracked/[id] page is the one place an item is "selected" by
// URL; the drawer is state (openItemId) and never touches the path.
const ITEM_DETAIL_PATTERN = /^\/tracked\/([^/]+)$/;

export function useItems() {
  const { user } = useAuth();
  const pathname = usePathname();
  const [items, setItems] = useState<Item[]>([]);
  // Starts true, not false - same reasoning as expenses-app.tsx's
  // summaryLoading: the effect below
  // early-returns without touching this while auth is still resolving (no
  // user yet), so starting at false let Home/Items briefly render their
  // real "nothing here" empty states with a still-empty items array,
  // before the actual fetch had even started.
  const [loading, setLoading] = useState(true);
  // A failed load is not an empty account - keep them apart so the UI can
  // offer a retry instead of "Add your first item".
  const [loadFailed, setLoadFailed] = useState(false);
  const [filter, setFilter] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  // Opens the Add Item modal on one bill - set by openAddItemFor, used by
  // Settings > Bank's "Track as item" so it opens this same
  // global modal instance instead of mounting a second one.
  const [presetSeriesId, setPresetSeriesId] = useState<string | null>(null);
  const [logModalItemId, setLogModalItemId] = useState<string | null>(null);
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const openItem = useCallback((id: string) => setOpenItemId(id), []);
  const closeItem = useCallback(() => setOpenItemId(null), []);

  const reloadItems = useCallback(() => {
    setLoading(true);
    setLoadFailed(false);
    getItems()
      .then(setItems)
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!user) {
      setItems([]);
      return;
    }
    reloadItems();
  }, [user, reloadItems]);

  // Without the page's loading state - for changes made elsewhere (a charge
  // moving between items, a bank sync handing out new charges).
  const refreshItems = useCallback(async () => {
    try {
      setItems(await getItems());
    } catch {
      // The list on screen stays; the next load will catch up.
    }
  }, []);

  const visibleItems = useMemo(
    () => items.filter((i) => matchesTagFilter(i, filter)),
    [items, filter],
  );

  // "Selected" is whichever item's detail is showing: the open drawer, else
  // the standalone page for the current URL.
  const selectedId = useMemo(
    () => openItemId ?? ITEM_DETAIL_PATTERN.exec(pathname)?.[1] ?? null,
    [openItemId, pathname],
  );
  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) ?? null,
    [items, selectedId],
  );
  // Opening an item, by drawer or page, is a view. Stamped locally first so
  // the sidebar's recent list reorders without waiting on the server.
  useEffect(() => {
    if (!selectedId) return;
    const now = new Date().toISOString();
    setItems((prev) =>
      prev.map((it) => (it.id === selectedId ? { ...it, lastViewedAt: now } : it)),
    );
    markItemViewed(selectedId).catch(() => {
      // Only ordering is lost; the next load reconciles.
    });
  }, [selectedId]);

  // The sidebar reflects the URL only; an open drawer is not a location.
  const routeItem = useMemo(() => {
    const id = ITEM_DETAIL_PATTERN.exec(pathname)?.[1];
    return id ? (items.find((i) => i.id === id) ?? null) : null;
  }, [items, pathname]);

  function replaceItem(updated: Item) {
    setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
  }

  // occurredAt is required and comes from LogEventModal (the sole caller,
  // see logModalItemId above) - it defaults to the *local* calendar day
  // (matching anchorDate's default in add-item-modal.tsx) rather than left
  // for the server to default, since the server falls back to
  // time.Now().UTC(), which reads as yesterday for anyone east of UTC in
  // the window right after local midnight before the UTC day has rolled
  // over. The modal also lets it be backdated within [lastLogged, today].
  const logReplacement = useCallback(async (id: string, occurredAt: string) => {
    try {
      const updated = await apiLogItemEvent(id, { occurredAt });
      replaceItem(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't log this item");
    }
  }, []);

  const openAddItemFor = useCallback((seriesId: string) => {
    setPresetSeriesId(seriesId);
    setAddOpen(true);
  }, []);

  // Always clears the preset on close, regardless of how the modal was
  // opened - otherwise a stale preset from a previous "Track as item" could
  // leak into the next plain "Add" click.
  const closeAddItem = useCallback(() => {
    setAddOpen(false);
    setPresetSeriesId(null);
  }, []);

  // iconSelection, when given, is applied as a follow-up setItemIcon call
  // right after creation succeeds, since CreateItemDraft has no icon field
  // of its own (icon is a display override, orthogonal to how an item is
  // created - see server/items/icon.go).
  const addItem = useCallback(
    async (draft: CreateItemDraft, iconSelection?: IconSelection) => {
      try {
        let created = await apiCreateItem(draft);
        if (iconSelection) created = await apiSetItemIcon(created.id, iconSelection);
        setItems((prev) => [created, ...prev]);
        closeAddItem();
        openItem(created.id);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't create item");
      }
    },
    [closeAddItem, openItem],
  );

  const editItem = useCallback(
    async (
      id: string,
      input: Parameters<typeof apiUpdateItem>[1],
    ) => {
      replaceItem(await apiUpdateItem(id, input));
    },
    [],
  );

  const editHistoryEvent = useCallback(
    async (
      id: string,
      eventId: string,
      input: { occurredAt: string; price?: number; notes?: string },
    ) => {
      replaceItem(await apiUpdateItemEvent(id, eventId, input));
    },
    [],
  );

  const removeHistoryEvent = useCallback(async (id: string, eventId: string) => {
    try {
      const updated = await apiDeleteItemEvent(id, eventId);
      replaceItem(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't delete history entry");
    }
  }, []);

  // Sequential, not parallel/batched server-side - deleting a handful of
  // history rows from the UI is rare and small-N, and each call already
  // recomputes stats correctly on its own (see deleteItemEvent), so a
  // dedicated bulk endpoint isn't worth the extra backend surface here.
  const removeHistoryEvents = useCallback(async (id: string, eventIds: string[]) => {
    let lastUpdated: Item | null = null;
    try {
      for (const eventId of eventIds) {
        lastUpdated = await apiDeleteItemEvent(id, eventId);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't delete selected entries");
    } finally {
      if (lastUpdated) replaceItem(lastUpdated);
    }
  }, []);

  const removeItem = useCallback(
    async (id: string) => {
      try {
        await apiDeleteItem(id);
        setItems((prev) => prev.filter((it) => it.id !== id));
        setOpenItemId((open) => (open === id ? null : open));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't delete item");
      }
    },
    [],
  );

  // Resolves with how many were deleted, or null if the request failed.
  const removeItems = useCallback(async (ids: string[]): Promise<number | null> => {
    try {
      const deleted = new Set(await apiBulkDeleteItems(ids));
      setItems((prev) => prev.filter((it) => !deleted.has(it.id)));
      setOpenItemId((open) => (open && deleted.has(open) ? null : open));
      return deleted.size;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't delete these items");
      return null;
    }
  }, []);

  // What an item follows at the bank, and charges put on it by hand. Linking
  // says whether it worked: a refusal is reported here.
  const followAtBank = useCallback(async (id: string, source: RuleSource) => {
    try {
      replaceItem(await apiAddItemRule(id, source));
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't follow this");
      return false;
    }
  }, []);

  const unfollowAtBank = useCallback(async (id: string, ruleId: string) => {
    try {
      replaceItem(await apiRemoveItemRule(id, ruleId));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't stop following this");
    }
  }, []);

  // Answers throw; the caller reports them.
  const answerQuestion = useCallback(async (id: string, transactionId: string, belongs: boolean) => {
    replaceItem(await apiAnswerItemQuestion(id, transactionId, belongs));
  }, []);

  const updateRule = useCallback(async (id: string, ruleId: string, edit: RuleEdit) => {
    replaceItem(await apiUpdateItemRule(id, ruleId, edit));
  }, []);

  // A charge another item owned moves here, so every item refreshes.
  const addCharges = useCallback(async (id: string, transactionIds: string[]) => {
    try {
      await apiAssignItemCharges(id, transactionIds);
      await refreshItems();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add these charges");
      return false;
    }
  }, [refreshItems]);

  // Lifecycle changes throw; the caller reports them through lib/save.ts.
  const endItem = useCallback(async (id: string, input: EndingInput) => {
    replaceItem(await apiEndItem(id, input));
  }, []);

  const changeItemEnding = useCallback(async (id: string, input: EndingInput) => {
    replaceItem(await apiChangeItemEnding(id, input));
  }, []);

  const removeItemEnding = useCallback(async (id: string) => {
    replaceItem(await apiRemoveItemEnding(id));
  }, []);

  const resumeItem = useCallback(async (id: string, on: string) => {
    replaceItem(await apiResumeItem(id, on));
  }, []);

  const extendInterval = useCallback(async (id: string) => {
    try {
      const updated = await apiExtendItemInterval(id);
      replaceItem(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't extend estimate");
    }
  }, []);

  // occurredAt sent explicitly as the local calendar day - same UTC
  // boundary pitfall as logReplacement above. quantity defaults to 1;
  // price is optional (same "not everyone wants to log it" rule as every
  // other quick action) but is what makes a backup purchase actually show
  // up in spend totals - see monthlySpendByType in lib/domain.ts.
  const addStock = useCallback(async (id: string, quantity?: number, price?: number) => {
    try {
      const updated = await apiAddStockPurchase(id, { occurredAt: toISO(new Date()), quantity, price });
      replaceItem(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add stock");
    }
  }, []);

  // Edits throw; the caller reports them through lib/save.ts.
  const adjustStockCount = useCallback(async (id: string, count: number) => {
    replaceItem(await apiAdjustStockCount(id, count));
  }, []);

  // These throw; callers report them (components/app/use-photo-input.ts).
  const setItemPhoto = useCallback(async (id: string, file: Blob) => {
    replaceItem(await itemPhotos.set(id, file));
  }, []);

  const removeItemPhoto = useCallback(async (id: string) => {
    replaceItem(await itemPhotos.remove(id));
  }, []);

  const setIcon = useCallback(async (id: string, selection: IconSelection) => {
    replaceItem(await apiSetItemIcon(id, selection));
  }, []);

  // Optimistic: the sidebar moves the item the moment it's (un)pinned.
  const setPinned = useCallback(async (id: string, pinned: boolean) => {
    const pinnedAt = pinned ? new Date().toISOString() : null;
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, pinnedAt: pinned ? (it.pinnedAt ?? pinnedAt) : null } : it)),
    );
    try {
      replaceItem(await apiSetItemPinned(id, pinned));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : pinned ? "Couldn't pin" : "Couldn't unpin");
      refreshItems();
    }
  }, [refreshItems]);

  // Returns the updated item so the caller can learn about tags the server
  // created along the way.
  const setTags = useCallback(async (id: string, input: { tagIds: string[]; newTags?: string[] }) => {
    const updated = await apiSetItemTags(id, input);
    replaceItem(updated);
    return updated;
  }, []);

  // A tag renamed or recoloured elsewhere: every item carrying it follows.
  const applyTagUpdate = useCallback((tag: Tag) => {
    setItems((prev) =>
      prev.map((it) => (it.tags.some((t) => t.id === tag.id) ? { ...it, tags: it.tags.map((t) => (t.id === tag.id ? tag : t)) } : it)),
    );
  }, []);

  const applyTagDelete = useCallback((id: string) => {
    setItems((prev) => prev.map((it) => (it.tags.some((t) => t.id === id) ? { ...it, tags: it.tags.filter((t) => t.id !== id) } : it)));
    setFilter((current) => (current === id ? null : current));
  }, []);

  // A deleted upload: the server already put its items back on their automatic icon.
  const applyCustomIconDelete = useCallback((id: string) => {
    setItems((prev) => prev.map((it) => (it.customIconId === id ? { ...it, customIconId: undefined } : it)));
  }, []);

  return {
    items,
    loading,
    loadFailed,
    reloadItems,
    refreshItems,
    applyCustomIconDelete,
    visibleItems,
    selectedItem,
    routeItem,
    selectedId,
    openItemId,
    openItem,
    closeItem,
    filter,
    setFilter,
    addOpen,
    setAddOpen,
    presetSeriesId,
    openAddItemFor,
    closeAddItem,
    logModalItemId,
    setLogModalItemId,
    logReplacement,
    addItem,
    editItem,
    editHistoryEvent,
    removeHistoryEvent,
    removeHistoryEvents,
    removeItem,
    removeItems,
    followAtBank,
    unfollowAtBank,
    answerQuestion,
    updateRule,
    addCharges,
    extendInterval,
    addStock,
    adjustStockCount,
    setIcon,
    setItemPhoto,
    removeItemPhoto,
    setPinned,
    setTags,
    endItem,
    changeItemEnding,
    removeItemEnding,
    resumeItem,
    applyTagUpdate,
    applyTagDelete,
  };
}
