"use client";

import { LoadError } from "./load-error";
import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { type Item, fromISO } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CategoryFilterSheet } from "./category-filter-sheet";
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
// A click always opens the item's detail - a dismissible sheet when
// navigated to client-side (from here, Home's due list, or the command
// palette), or the real standalone page on a direct link/refresh/share of
// the same URL - see app/(app)/@modal/(.)items/[id]/page.tsx.
export function ItemsView({
  items,
  allItems,
  loading,
  loadFailed,
  onRetry,
  filter,
  onFilter,
  currency,
  selectedId,
  onOpenItem,
  onAdd,
  hasItems,
}: {
  items: Item[];
  allItems: Item[];
  loading: boolean;
  loadFailed: boolean;
  onRetry: () => void;
  filter: string | null;
  onFilter: (c: string | null) => void;
  currency?: string;
  selectedId?: string | null;
  onOpenItem: (id: string) => void;
  onAdd: () => void;
  hasItems: boolean;
}) {
  const [density, setDensity] = useState<Density>("grid");
  const [sort, setSort] = useState<SortKey>("predicted");
  const sorted = useMemo(() => sortItems(items, sort), [items, sort]);
  const filtered = Boolean(filter);

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      {loading ? (
        <ItemsSkeleton />
      ) : (
        // overflow-y-auto and padding deliberately live on different
        // elements - padding on the same box as overflow-y-auto pushes the
        // native scrollbar in from the true edge (it renders inside the
        // padding box), which read as "not flush to the window."
        <div className="min-h-0 flex-1 overflow-y-auto animate-fade-in">
          <div className="p-6">
            {loadFailed && !hasItems ? (
              <LoadError title="Couldn't load your items" onRetry={onRetry} className="h-full" />
            ) : !hasItems ? (
              <EmptyState onAdd={onAdd} filtered={filtered} className="h-full" />
            ) : (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="shrink-0 text-caption2 font-medium uppercase tracking-widest text-faint">
                    {sorted.length} items
                  </span>
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="md:hidden">
                      <CategoryFilterSheet items={allItems} filter={filter} onFilter={onFilter} />
                    </div>
                    <SortSelect value={sort} options={SORT_OPTIONS} onChange={setSort} />
                    <DensityToggle density={density} onChange={setDensity} />
                    {/* Add's mobile entry point - no raised tab bar button
                        for it (see bottom-tab-bar.tsx), so it lives here
                        instead, the same way Reminders/Notes put "+" in
                        the relevant list's own header rather than in the
                        tab bar. Desktop still has the sidebar's button.
                        Filled (matching the sidebar's own accent-filled add
                        button) and a size step up from the read-only
                        sort/density toggles beside it - it's the one
                        primary action in this row, not another view option. */}
                    <Button
                      variant="default"
                      size="icon-lg"
                      aria-label="Add item"
                      onClick={onAdd}
                      className="ml-1 rounded-full md:hidden"
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                {sorted.length === 0 ? (
                  <EmptyState onAdd={onAdd} onClearFilter={() => onFilter(null)} filtered={filtered} />
                ) : density === "grid" ? (
                  <div
                    className="grid gap-4"
                    style={{ gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))" }}
                  >
                    {sorted.map((item) => (
                      <ItemCard
                        key={item.id}
                        item={item}
                        currency={currency}
                        selected={item.id === selectedId}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="-mx-6">
                    <ItemsTable
                      items={sorted}
                      currency={currency}
                      selectedId={selectedId}
                      onSelectItem={onOpenItem}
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
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))" }}
      >
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="aspect-square w-full" />
        ))}
      </div>
    </div>
  );
}
