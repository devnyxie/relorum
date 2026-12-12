"use client";

import { LoadError } from "./load-error";
import { useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { type Item, type Tag } from "@/lib/domain";
import { type PaletteColor } from "@/lib/palette";
import {
  DEFAULT_ITEM_SORT,
  parseItemSort,
  serializeItemSort,
  sortItems,
  type ItemSort,
  type ItemSortId,
} from "@/lib/item-sort";
import { ItemsTable } from "./items-table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TagFilterBar } from "./tag-filter-bar";
import { PageHeader } from "./page-header";
import { ItemCompactList } from "./item-compact-list";
import { cn } from "@/lib/utils";
import { EmptyState, ItemsViewToggle, type ItemsViewMode } from "./item-list";
import { Select, type SelectOption } from "@/components/ui/select";

// The list's sort menu offers the common orders; the table can sort by any
// column, and a table-only order still shows in the menu by name.
const SORT_OPTIONS: { sort: ItemSort; label: string }[] = [
  { sort: DEFAULT_ITEM_SORT, label: "Next predicted date" },
  { sort: { id: "name", desc: false }, label: "Name" },
  { sort: { id: "type", desc: false }, label: "Type" },
  { sort: { id: "price", desc: true }, label: "Price" },
  { sort: { id: "added", desc: true }, label: "Recently added" },
];

const SORT_LABELS: Record<ItemSortId, string> = {
  predicted: "Next predicted date",
  name: "Name",
  type: "Type",
  price: "Price",
  lastLogged: "Last logged",
  added: "Added",
};

function sortMenuOptions(current: ItemSort): SelectOption[] {
  const options = SORT_OPTIONS.map((o) => ({ value: serializeItemSort(o.sort), label: o.label }));
  const key = serializeItemSort(current);
  if (!options.some((o) => o.value === key)) {
    options.unshift({ value: key, label: `${SORT_LABELS[current.id]} (${current.desc ? "descending" : "ascending"})` });
  }
  return options;
}

// View and sort live in the URL, so a reload or a shared link keeps them.
function useItemsViewParams() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const view: ItemsViewMode = searchParams.get("view") === "table" ? "table" : "list";
  const sort = parseItemSort(searchParams.get("sort"));

  function update(next: { view?: ItemsViewMode; sort?: ItemSort }) {
    const params = new URLSearchParams(searchParams);
    if (next.view) {
      if (next.view === "list") params.delete("view");
      else params.set("view", next.view);
    }
    if (next.sort) {
      const value = serializeItemSort(next.sort);
      if (value === serializeItemSort(DEFAULT_ITEM_SORT)) params.delete("sort");
      else params.set("sort", value);
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  return {
    view,
    sort,
    setView: (view: ItemsViewMode) => update({ view }),
    setSort: (sort: ItemSort) => update({ sort }),
  };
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
  onDeleteItems,
  onCreateTag,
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
  onDeleteItems: (ids: string[]) => Promise<number | null>;
  onCreateTag: (name: string, color?: PaletteColor) => Promise<boolean>;
  hasItems: boolean;
}) {
  const { view, sort, setView, setSort } = useItemsViewParams();
  const sorted = useMemo(() => sortItems(items, sort), [items, sort]);
  const filtered = Boolean(filter);

  const showControls = !loading && hasItems;

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <PageHeader section="tracked" detail={showControls ? sorted.length : undefined}>
        {showControls && (
          <>
            <Select
              appearance="pill"
              ariaLabel="Sort items"
              value={serializeItemSort(sort)}
              options={sortMenuOptions(sort)}
              onChange={(key) => setSort(parseItemSort(key))}
            />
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
                  <TagFilterBar
                    tags={tags}
                    items={allItems}
                    currency={currency}
                    filter={filter}
                    onFilter={onFilter}
                    onCreateTag={onCreateTag}
                  />
                </div>
                {sorted.length === 0 ? (
                  <EmptyState onAdd={onAdd} onClearFilter={() => onFilter(null)} filtered={filtered} />
                ) : (
                  <>
                <div className={cn("mx-auto max-w-2xl", view === "table" && "md:hidden")}>
                  <ItemCompactList
                    items={sorted}
                    selectedId={selectedId}
                    grouped={sort.id === "predicted" && !sort.desc}
                  />
                </div>
                {view === "table" && (
                  <div className="-mx-6 hidden md:block">
                    <ItemsTable
                      items={sorted}
                      sort={sort}
                      onSortChange={setSort}
                      selectedId={selectedId}
                      onOpenItem={onOpenItem}
                      onDeleteItems={onDeleteItems}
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
