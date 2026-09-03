"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { toISO, type Item } from "./jinsei";
import { useAuth } from "./auth-context";
import {
  addBackupPurchase as apiAddBackupPurchase,
  addBankLink as apiAddBankLink,
  createItem as apiCreateItem,
  deleteItem as apiDeleteItem,
  deleteItemEvent as apiDeleteItemEvent,
  extendItemInterval as apiExtendItemInterval,
  logItemEvent as apiLogItemEvent,
  removeBankLink as apiRemoveBankLink,
  setBackupCount as apiSetBackupCount,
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

  // occurredAt is sent explicitly as the *local* calendar day (matching
  // anchorDate's default in add-item-modal.tsx) rather than left for the
  // server to default - the server falls back to time.Now().UTC(), which
  // reads as yesterday for anyone east of UTC in the window right after
  // local midnight before the UTC day has rolled over, producing a log
  // dated a day earlier than the item's own creation event.
  const logReplacement = useCallback(async (id: string) => {
    try {
      const updated = await apiLogItemEvent(id, { occurredAt: toISO(new Date()) });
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

  const addBankLink = useCallback(
    async (id: string, input: { pattern: string; cleanName?: string }) => {
      try {
        const updated = await apiAddBankLink(id, input);
        replaceItem(updated);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't link payment");
      }
    },
    [],
  );

  const removeBankLink = useCallback(async (id: string, linkId: string) => {
    try {
      const updated = await apiRemoveBankLink(id, linkId);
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
  // up in spend totals - see monthlySpendByType in lib/jinsei.ts.
  const addBackup = useCallback(async (id: string, quantity?: number, price?: number) => {
    try {
      const updated = await apiAddBackupPurchase(id, { occurredAt: toISO(new Date()), quantity, price });
      replaceItem(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add backup");
    }
  }, []);

  const setBackupCount = useCallback(async (id: string, count: number) => {
    try {
      const updated = await apiSetBackupCount(id, count);
      replaceItem(updated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't update backup count");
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
    logReplacement,
    addItem,
    editItem,
    editHistoryEvent,
    removeHistoryEvent,
    removeHistoryEvents,
    removeItem,
    addBankLink,
    removeBankLink,
    extendInterval,
    addBackup,
    setBackupCount,
  };
}
