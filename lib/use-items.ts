"use client";

import { useCallback, useMemo, useState } from "react";
import { ITEMS, TODAY, type Item, type ItemType, toISO, fromISO, addDays } from "./jinsei";

export function useItems() {
  const [items, setItems] = useState<Item[]>(ITEMS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const visibleItems = useMemo(
    () => (filter ? items.filter((i) => i.category === filter) : items),
    [items, filter],
  );

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) ?? null,
    [items, selectedId],
  );

  // Clicking the already-selected item again closes it, rather than
  // re-opening the same panel it's already showing.
  const selectItem = useCallback((id: string) => {
    setSelectedId((current) => (current === id ? null : id));
  }, []);

  const logReplacement = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const nextDate = toISO(
          addDays(fromISO(it.predictedNext), it.avgIntervalDays),
        );
        const kind =
          it.type === "subscription"
            ? "renewal"
            : it.type === "obligation"
              ? "payment"
              : it.type === "durable"
                ? "replacement"
                : "purchase";
        const lastPrice = it.history[0]?.price;
        return {
          ...it,
          lastLogged: toISO(TODAY),
          predictedNext: nextDate,
          history: [
            {
              id: `${id}-${Date.now()}`,
              date: toISO(TODAY),
              kind,
              price: lastPrice,
            },
            ...it.history,
          ],
        };
      }),
    );
  }, []);

  const addItem = useCallback(
    (draft: {
      name: string;
      type: ItemType;
      category: string;
      notes?: string;
    }) => {
      const id = `${draft.name.toLowerCase().replace(/\s+/g, "-")}-${Date.now()}`;
      const interval = 30;
      const newItem: Item = {
        id,
        name: draft.name,
        type: draft.type,
        category: draft.category,
        avgIntervalDays: interval,
        lastLogged: toISO(TODAY),
        predictedNext: toISO(addDays(TODAY, interval)),
        notes: draft.notes,
        history: [
          {
            id: `${id}-seed`,
            date: toISO(TODAY),
            kind:
              draft.type === "subscription"
                ? "renewal"
                : draft.type === "obligation"
                  ? "payment"
                  : "purchase",
          },
        ],
      };
      setItems((prev) => [...prev, newItem]);
      setAddOpen(false);
      setSelectedId(id);
    },
    [],
  );

  return {
    items,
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
  };
}
