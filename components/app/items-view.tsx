"use client";

import { useMemo, useState } from "react";
import { type Item, fromISO } from "@/lib/domain";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DensityToggle,
  EmptyState,
  ItemCard,
  ItemsTable,
  SortSelect,
  type Density,
} from "./item-list";

type SortKey = "predicted" | "name" | "category" | "type" | "added";

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "predicted", label: "Next predicted date" },
  { key: "name", label: "Name" },
  { key: "category", label: "Category" },
  { key: "type", label: "Type" },
  { key: "added", label: "Recently added" },
];

function sortItems(items: Item[], sort: SortKey): Item[] {
  const list = items.map((item, index) => ({ item, index }));
  list.sort((a, b) => {
    switch (sort) {
      case "category":
        return (
          a.item.category.localeCompare(b.item.category) ||
          a.item.name.localeCompare(b.item.name)
        );
      case "type":
        return (
          a.item.type.localeCompare(b.item.type) || a.item.name.localeCompare(b.item.name)
        );
      case "added":
        return b.index - a.index;
      case "name":
        return a.item.name.localeCompare(b.item.name);
      default:
        return (
          fromISO(a.item.predictedNext).getTime() - fromISO(b.item.predictedNext).getTime()
        );
    }
  });
  return list.map((entry) => entry.item);
}

// Pure inventory: what's tracked, sortable and browsable as a grid or
// table. The financial pulse (monthly recurring spend, what's due soon)
// lives on Home instead (see home-view.tsx) - this page is just the list.
//
// A click always opens the mini side panel, same as Home's due list and
// the command palette - one consistent rule app-wide (click = peek). The
// only way to the item's full page is the explicit "open in full" arrow
// on each row/card, which every one of those surfaces also carries.
export function ItemsView({
  items,
  loading,
  filter,
  selectedId,
  onOpenItem,
  onOpenItemFull,
  onAdd,
  hasItems,
}: {
  items: Item[];
  loading: boolean;
  filter: string | null;
  selectedId?: string | null;
  onOpenItem: (id: string) => void;
  onOpenItemFull: (id: string) => void;
  onAdd: () => void;
  hasItems: boolean;
}) {
  const [density, setDensity] = useState<Density>("grid");
  const [sort, setSort] = useState<SortKey>("predicted");
  const sorted = useMemo(() => sortItems(items, sort), [items, sort]);
  const filtered = Boolean(filter);

  return (
    <main className="relative flex min-w-0 flex-1 flex-col bg-background">
      {loading ? (
        <ItemsSkeleton />
      ) : (
        // overflow-y-auto and padding deliberately live on different
        // elements - padding on the same box as overflow-y-auto pushes the
        // native scrollbar in from the true edge (it renders inside the
        // padding box), which read as "not flush to the window."
        <div className="min-h-0 flex-1 overflow-y-auto animate-fade-in">
          <div className="p-6">
            {!hasItems ? (
              <EmptyState onAdd={onAdd} filtered={filtered} className="h-full" />
            ) : (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-widest text-faint">
                    {sorted.length} items
                  </span>
                  <div className="flex items-center gap-2">
                    <SortSelect value={sort} options={SORT_OPTIONS} onChange={setSort} />
                    <DensityToggle density={density} onChange={setDensity} />
                  </div>
                </div>
                {density === "grid" ? (
                  <div
                    className="grid gap-4"
                    style={{ gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))" }}
                  >
                    {sorted.map((item) => (
                      <ItemCard
                        key={item.id}
                        item={item}
                        selected={item.id === selectedId}
                        onClick={() => onOpenItem(item.id)}
                        onOpenFull={() => onOpenItemFull(item.id)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="-mx-6">
                    <ItemsTable
                      items={sorted}
                      selectedId={selectedId}
                      onSelectItem={onOpenItem}
                      onOpenFull={onOpenItemFull}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function ItemsSkeleton() {
  return (
    <div className="p-6">
      <div
        className="grid gap-4"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))" }}
      >
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="aspect-square w-full" />
        ))}
      </div>
    </div>
  );
}
