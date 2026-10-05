"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { toISO, type Item, type PlanningVisibility } from "./domain";
import { useAuth } from "./auth-context";
import type { PaymentSeries } from "./bank-api";
import type { IconSelection } from "./icon-selection";
import {
  addStockPurchase as apiAddStockPurchase,
  linkItemSeries as apiLinkItemSeries,
  linkItemBinding as apiLinkItemBinding,
  createItem as apiCreateItem,
  createItemFromBinding as apiCreateItemFromBinding,
  deleteItem as apiDeleteItem,
  deleteItemEvent as apiDeleteItemEvent,
  extendItemInterval as apiExtendItemInterval,
  logItemEvent as apiLogItemEvent,
  setItemIcon as apiSetItemIcon,
  unlinkItemSeries as apiUnlinkItemSeries,
  unbindItem as apiUnbindItem,
  adjustStockCount as apiAdjustStockCount,
  trackPaymentSeries as apiTrackPaymentSeries,
  updateItem as apiUpdateItem,
  updateItemEvent as apiUpdateItemEvent,
  getItems,
  type CreateItemDraft,
  type ItemBinding,
  type NewItemBasics,
} from "./items-api";

// The standalone /tracked/[id] page is the one place an item is "selected" by
// URL; the drawer is state (openItemId) and never touches the path.
const ITEM_DETAIL_PATTERN = /^\/tracked\/([^/]+)$/;

export function useItems() {
  const { user } = useAuth();
  const pathname = usePathname();
  const [items, setItems] = useState<Item[]>([]);
  // Starts true, not false - same reasoning as expenses-app.tsx's
  // summaryLoading/settings-app.tsx's statusLoading: the effect below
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
  // Seeds the Add Item modal's inline series picker with a preselected
  // series - set by openAddItemFor, used by payment-series-suggestions.tsx's
  // "Track as item" so it opens this same global modal instance instead of
  // mounting a second one (see add-item-modal.tsx's initialSeries prop).
  const [presetSeries, setPresetSeries] = useState<PaymentSeries | null>(null);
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

  const visibleItems = useMemo(
    () => (filter ? items.filter((i) => i.category === filter) : items),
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

  // Opens the global Add Item modal preselected to a series - used by
  // payment-series-suggestions.tsx's "Track as item" so it drives this one
  // shared modal instance instead of mounting its own (see
  // add-item-modal.tsx's initialSeries prop).
  const openAddItemFor = useCallback((series: PaymentSeries) => {
    setPresetSeries(series);
    setAddOpen(true);
  }, []);

  // Always clears presetSeries on close, regardless of how the modal was
  // opened - otherwise a stale preset from a previous "Track as item" could
  // leak into the next plain "Add" click.
  const closeAddItem = useCallback(() => {
    setAddOpen(false);
    setPresetSeries(null);
  }, []);

  // iconSelection, when given, is applied as a follow-up setItemIcon call
  // right after creation succeeds - mirrors this hook's own "create, then
  // a follow-up call" shape (see trackSeries/trackBinding below), since
  // CreateItemDraft has no icon field of its own (icon is a display
  // override, orthogonal to how an item is created - see
  // server/items/icon.go).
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

  // The series-linked counterpart to addItem - creates the item pre-linked
  // to a payment_series in one step (see lib/items-api.ts's
  // trackPaymentSeries), fired by AddItemModal's onTrack whenever a series
  // is selected. Reachable from every global "Add" entry point now, not
  // just payment-series-suggestions.tsx's suggestion cards.
  const trackSeries = useCallback(
    async (seriesId: string, input: NewItemBasics, iconSelection?: IconSelection) => {
      try {
        let created = await apiTrackPaymentSeries(seriesId, input);
        if (iconSelection) created = await apiSetItemIcon(created.id, iconSelection);
        setItems((prev) => [created, ...prev]);
        closeAddItem();
        openItem(created.id);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't track this item");
      }
    },
    [closeAddItem, openItem],
  );

  // The binding counterpart to trackSeries - creates the item pre-bound to
  // a whole category/merchant/keyword pattern in one step (see
  // lib/items-api.ts's createItemFromBinding), fired by AddItemModal's
  // onTrackBinding.
  const trackBinding = useCallback(
    async (binding: ItemBinding, input: NewItemBasics, iconSelection?: IconSelection) => {
      try {
        let created = await apiCreateItemFromBinding(binding, input);
        if (iconSelection) created = await apiSetItemIcon(created.id, iconSelection);
        setItems((prev) => [created, ...prev]);
        closeAddItem();
        openItem(created.id);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't track this item");
      }
    },
    [closeAddItem, openItem],
  );

  const editItem = useCallback(
    async (
      id: string,
      input: {
        name: string;
        category: string;
        page?: string;
        intervalDays?: number;
        intervalMinDays?: number;
        intervalMaxDays?: number;
        price?: number;
        planningVisibility?: PlanningVisibility;
      },
    ) => {
      try {
        const updated = await apiUpdateItem(id, input);
        replaceItem(updated);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't update item");
      }
    },
    [],
  );

  const editHistoryEvent = useCallback(
    async (
      id: string,
      eventId: string,
      input: { occurredAt: string; price?: number; notes?: string },
    ) => {
      try {
        const updated = await apiUpdateItemEvent(id, eventId, input);
        replaceItem(updated);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't update history entry");
      }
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

  const linkSeries = useCallback(async (id: string, seriesId: string) => {
    try {
      const updated = await apiLinkItemSeries(id, seriesId);
      replaceItem(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't link payment");
    }
  }, []);

  // Binds an existing item to a category/merchant/keyword pattern - the
  // binding counterpart to linkSeries, fired from LinkPaymentModal's
  // Category/Keyword tabs and its Payment tab's "track this merchant"
  // action.
  const linkBinding = useCallback(async (id: string, binding: ItemBinding) => {
    try {
      const updated = await apiLinkItemBinding(id, binding);
      replaceItem(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't link this pattern");
    }
  }, []);

  const unlinkSeries = useCallback(async (id: string) => {
    try {
      const updated = await apiUnlinkItemSeries(id);
      replaceItem(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't remove link");
    }
  }, []);

  const unbind = useCallback(async (id: string) => {
    try {
      const updated = await apiUnbindItem(id);
      replaceItem(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't remove binding");
    }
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

  const adjustStockCount = useCallback(async (id: string, count: number) => {
    try {
      const updated = await apiAdjustStockCount(id, count);
      replaceItem(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't update stock count");
    }
  }, []);

  // Commits immediately on selection, same as every other inline edit on
  // the item detail page (see item-detail-view.tsx / inline-editable.tsx).
  const setIcon = useCallback(async (id: string, selection: IconSelection) => {
    try {
      const updated = await apiSetItemIcon(id, selection);
      replaceItem(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't update icon");
    }
  }, []);

  return {
    items,
    loading,
    loadFailed,
    reloadItems,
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
    presetSeries,
    openAddItemFor,
    closeAddItem,
    logModalItemId,
    setLogModalItemId,
    logReplacement,
    addItem,
    trackSeries,
    trackBinding,
    editItem,
    editHistoryEvent,
    removeHistoryEvent,
    removeHistoryEvents,
    removeItem,
    linkSeries,
    linkBinding,
    unlinkSeries,
    unbind,
    extendInterval,
    addStock,
    adjustStockCount,
    setIcon,
  };
}
