"use client";

import { useState, useCallback } from "react";
import {
  ITEMS,
  TODAY,
  type Item,
  type ItemType,
  toISO,
  fromISO,
  addDays,
} from "@/lib/jinsei";
import { Sidebar } from "./sidebar";
import { MainCalendar } from "./main-calendar";
import { OverviewView } from "./overview";
import { DetailPanel } from "./detail-panel";
import { AddItemModal } from "./add-item-modal";

export type ViewMode = "week" | "month" | "year";
export type Destination = "calendar" | "overview";

export function JinseiApp() {
  const [items, setItems] = useState<Item[]>(ITEMS);
  const [destination, setDestination] = useState<Destination>("calendar");
  const [view, setView] = useState<ViewMode>("month");
  const [cursor, setCursor] = useState<Date>(TODAY);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const visibleItems = filter
    ? items.filter((i) => i.category === filter)
    : items;

  const selectedItem = items.find((i) => i.id === selectedId) ?? null;

  const jumpToDay = useCallback((d: Date) => {
    setCursor(d);
    setSelectedDay(d);
    if (d.getFullYear() === TODAY.getFullYear()) {
      // stay in current view
    }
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

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <Sidebar
        items={items}
        cursor={cursor}
        filter={filter}
        destination={destination}
        onDestination={setDestination}
        onSelectDay={jumpToDay}
        onSelectItem={setSelectedId}
        onFilter={setFilter}
        onAdd={() => setAddOpen(true)}
      />

      {destination === "calendar" ? (
        <MainCalendar
          items={visibleItems}
          allCount={items.length}
          view={view}
          setView={setView}
          cursor={cursor}
          setCursor={setCursor}
          selectedDay={selectedDay}
          setSelectedDay={setSelectedDay}
          filter={filter}
          onSelectItem={setSelectedId}
          onAdd={() => setAddOpen(true)}
          hasItems={items.length > 0}
        />
      ) : (
        <OverviewView
          items={visibleItems}
          filter={filter}
          onSelectItem={setSelectedId}
          onAdd={() => setAddOpen(true)}
          hasItems={visibleItems.length > 0}
        />
      )}

      {selectedItem && (
        <DetailPanel
          item={selectedItem}
          onClose={() => setSelectedId(null)}
          onLog={() => logReplacement(selectedItem.id)}
        />
      )}

      {addOpen && (
        <AddItemModal onClose={() => setAddOpen(false)} onSave={addItem} />
      )}
    </div>
  );
}
