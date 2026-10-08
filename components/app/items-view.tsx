"use client";

import { LoadError } from "./load-error";
import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { type Item, type Tag, fromISO } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TagFilterBar } from "./tag-filter-bar";
import { PageHeader } from "./page-header";
import { ItemCompactList } from "./item-compact-list";
import { cn } from "@/lib/utils";
import {
  EmptyState,
  ItemsTable,
  ItemsViewToggle,
  SortSelect,
  type ItemsViewMode,
} from "./item-list";

type SortKey = "predicted" | "name" | "type" | "added";

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "predicted", label: "Next predicted date" },
  { key: "name", label: "Name" },
  { key: "type", label: "Type" },
  { key: "added", label: "Recently added" },
];

function sortItems(items: Item[], sort: SortKey): Item[] {
  const list = items.map((item, index) => ({ item, index }));
  list.sort((a, b) => {
    switch (sort) {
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
// A click opens the item's drawer without changing the URL; the standalone
// page at /tracked/[id] is the deep link.
export function ItemsView({
  items,
  allItems,
  tags,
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
  tags: Tag[];
  loading: boolean;
  loadFailed: boolean;
  onRetry: () => void;
  filter: string | null;
  onFilter: (c: string | null) => void;
  currency: string;
  selectedId?: string | null;
  onOpenItem: (id: string) => void;
  onAdd: () => void;
  hasItems: boolean;
}) {
  const [view, setView] = useState<ItemsViewMode>("list");
  const [sort, setSort] = useState<SortKey>("predicted");
  const sorted = useMemo(() => sortItems(items, sort), [items, sort]);
  const filtered = Boolean(filter);

  const showControls = !loading && hasItems;

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <PageHeader title="Tracked" detail={showControls ? sorted.length : undefined}>
        {showControls && (
          <>
            <SortSelect value={sort} options={SORT_OPTIONS} onChange={setSort} />
            <ItemsViewToggle view={view} onChange={setView} />
            {/* Add's mobile entry point - no raised tab bar button for it
                (see bottom-tab-bar.tsx), so it lives in the page header the
                way Reminders/Notes put "+" in the list's own header. Desktop
                has the sidebar's button. Filled and a size up: it's the one
                primary action here, not another view option. */}
            <Button
              variant="default"
              size="icon-lg"
              aria-label="Add item"
              onClick={onAdd}
              className="ml-1 rounded-full md:hidden"
            >
              <Plus className="h-4 w-4" />
            </Button>
          </>
        )}
      </PageHeader>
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
              <LoadError title="Couldn't load what you track" onRetry={onRetry} className="h-full" />
            ) : !hasItems ? (
              <EmptyState onAdd={onAdd} filtered={filtered} className="h-full" />
            ) : (
              <>
                <div className={cn("mb-5", view === "list" ? "mx-auto max-w-2xl" : "max-md:mx-auto max-md:max-w-2xl")}>
                  <TagFilterBar tags={tags} items={allItems} currency={currency} filter={filter} onFilter={onFilter} />
                </div>
                {sorted.length === 0 ? (
                  <EmptyState onAdd={onAdd} onClearFilter={() => onFilter(null)} filtered={filtered} />
                ) : (
                  <>
                <div className={cn("mx-auto max-w-2xl", view === "table" && "md:hidden")}>
                  <ItemCompactList
                    items={sorted}
                    currency={currency}
                    selectedId={selectedId}
                    grouped={sort === "predicted"}
                  />
                </div>
                {view === "table" && (
                  <div className="-mx-6 hidden md:block">
                    <ItemsTable
                      items={sorted}
                      currency={currency}
                      selectedId={selectedId}
                      onSelectItem={onOpenItem}
                    />
                  </div>
                )}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function ItemsSkeleton() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-2 p-6">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full rounded-2xl" />
      ))}
    </div>
  );
}
