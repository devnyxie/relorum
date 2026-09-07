"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { toISO, type Item } from "./domain";
import { useAuth } from "./auth-context";
import {
  addStockPurchase as apiAddStockPurchase,
  linkItemSeries as apiLinkItemSeries,
  createItem as apiCreateItem,
  deleteItem as apiDeleteItem,
  deleteItemEvent as apiDeleteItemEvent,
  extendItemInterval as apiExtendItemInterval,
  logItemEvent as apiLogItemEvent,
  unlinkItemSeries as apiUnlinkItemSeries,
  adjustStockCount as apiAdjustStockCount,
  updateItem as apiUpdateItem,
  updateItemEvent as apiUpdateItemEvent,
  getItems,
  type CreateItemDraft,
} from "./items-api";

export function useItems() {
  const { user } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [logModalItemId, setLogModalItemId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setItems([]);
      return;
    }
    setLoading(true);
    getItems()
      .then(setItems)
      .catch(() => {
        // Not yet signed in / bank sync not configured - leave items empty
        // rather than erroring the page.
      })
      .finally(() => setLoading(false));
  }, [user]);

  const visibleItems = useMemo(
    () => (filter ? items.filter((i) => i.category === filter) : items),
    [items, filter],
  );

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) ?? null,
    [items, selectedId],
  );

  function replaceItem(updated: Item) {
    setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
  }

  // Clicking the already-selected item again closes it, rather than
  // re-opening the same panel it's already showing.
  const selectItem = useCallback((id: string) => {
    setSelectedId((current) => (current === id ? null : id));
  }, []);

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

  const addItem = useCallback(async (draft: CreateItemDraft) => {
    try {
      const created = await apiCreateItem(draft);
      setItems((prev) => [created, ...prev]);
      setAddOpen(false);
      setSelectedId(created.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't create item");
    }
  }, []);

  // For an item created somewhere other than this hook's own addItem - e.g.
  // "Track as item" on a payment-series suggestion (settings-app.tsx), which
  // calls trackPaymentSeries directly rather than going through addItem's
  // create-item request shape. Folds the result into the same items list so
  // Home/Items reflect it immediately instead of waiting for the next
  // getItems() refetch.
  const receiveItem = useCallback((created: Item) => {
    setItems((prev) => [created, ...prev]);
  }, []);

  const editItem = useCallback(
    async (
      id: string,
      input: {
        name: string;
        category: string;
        notes?: string;
        intervalDays?: number;
        intervalMinDays?: number;
        intervalMaxDays?: number;
        price?: number;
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
        setSelectedId((current) => (current === id ? null : current));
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

  const unlinkSeries = useCallback(async (id: string) => {
    try {
      const updated = await apiUnlinkItemSeries(id);
      replaceItem(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't remove link");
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

  return {
    items,
    loading,
    visibleItems,
    selectedItem,
    selectedId,
    setSelectedId,
    selectItem,
    filter,
    setFilter,
    addOpen,
    setAddOpen,
    logModalItemId,
    setLogModalItemId,
    logReplacement,
    addItem,
    receiveItem,
    editItem,
    editHistoryEvent,
    removeHistoryEvent,
    removeHistoryEvents,
    removeItem,
    linkSeries,
    unlinkSeries,
    extendInterval,
    addStock,
    adjustStockCount,
  };
}
