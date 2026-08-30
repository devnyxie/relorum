"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { type Item } from "./jinsei";
import { useAuth } from "./auth-context";
import {
  addBankLink as apiAddBankLink,
  createItem as apiCreateItem,
  deleteItem as apiDeleteItem,
  logItemEvent as apiLogItemEvent,
  removeBankLink as apiRemoveBankLink,
  updateItem as apiUpdateItem,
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

  const logReplacement = useCallback(async (id: string) => {
    try {
      const updated = await apiLogItemEvent(id, {});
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
    async (id: string, input: { name: string; category: string; notes?: string }) => {
      try {
        const updated = await apiUpdateItem(id, input);
        replaceItem(updated);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't update item");
      }
    },
    [],
  );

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
    removeItem,
    addBankLink,
    removeBankLink,
  };
}
