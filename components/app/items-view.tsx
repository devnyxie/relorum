"use client";

import { LoadError } from "./load-error";
import { useMemo } from "react";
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
import { GallerySkeleton } from "./gallery-skeleton";
import { ItemsTable } from "./items-table";
import { DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { TagFilterBar } from "./tag-filter-bar";
import { PageAddButton, PageHeader } from "./page-header";
import { ItemGroups } from "./item-groups";
import { cn } from "@/lib/utils";
import { EmptyState } from "./item-list";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { useTrackedView, type TrackedLayout } from "@/lib/view-settings";
import { ViewChoice, ViewMenu, type ViewChoiceOption } from "./view-menu";
import { LayoutGrid, List, Table2 } from "lucide-react";

const LAYOUTS: ViewChoiceOption<TrackedLayout>[] = [
  { value: "list", label: "List", Icon: List },
  { value: "gallery", label: "Gallery", Icon: LayoutGrid },
  { value: "table", label: "Table", Icon: Table2 },
];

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

function sortMenuOptions(current: ItemSort): ViewChoiceOption<string>[] {
  const options = SORT_OPTIONS.map((o) => ({ value: serializeItemSort(o.sort), label: o.label }));
  const key = serializeItemSort(current);
  if (!options.some((o) => o.value === key)) {
    options.unshift({ value: key, label: `${SORT_LABELS[current.id]} (${current.desc ? "descending" : "ascending"})` });
  }
  return options;
}

// The table's columns need width: a narrow screen isn't offered it, and
// shows the list while the choice waits for a wider one.
function useShownLayout(chosen: TrackedLayout) {
  const tableFits = useIsDesktop() !== false;
  return {
    layout: chosen === "table" && !tableFits ? "list" : chosen,
    layouts: tableFits ? LAYOUTS : LAYOUTS.filter((l) => l.value !== "table"),
  };
}

// Pure inventory: what's tracked, sortable and browsable as a list,
// gallery or table. The financial pulse (monthly recurring spend, what's due soon)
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
  const { layout: chosen, sort, setLayout, setSort } = useTrackedView();
  const { layout, layouts } = useShownLayout(chosen);
  const sorted = useMemo(() => sortItems(items, sort), [items, sort]);
  const filtered = Boolean(filter);

  const showControls = !loading && hasItems;

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <PageHeader section="tracked" column={layout === "table" ? undefined : "2xl"} detail={showControls ? sorted.length : undefined}>
        {showControls && (
          <>
            <ViewMenu>
              <ViewChoice label="Layout" value={layout} options={layouts} onChange={setLayout} />
              <DropdownMenuSeparator />
              <ViewChoice
                label="Sort by"
                value={serializeItemSort(sort)}
                options={sortMenuOptions(sort)}
                onChange={(key) => setSort(parseItemSort(key))}
              />
            </ViewMenu>
            <PageAddButton label="Add" onClick={onAdd} />
          </>
        )}
      </PageHeader>
      {loading ? (
        <ItemsSkeleton layout={layout} />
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
                <div className={cn("mb-5", layout !== "table" && "mx-auto max-w-[39rem]")}>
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
                ) : layout === "table" ? (
                  <div className="-mx-6">
                    <ItemsTable
                      items={sorted}
                      sort={sort}
                      onSortChange={setSort}
                      selectedId={selectedId}
                      onOpenItem={onOpenItem}
                      onDeleteItems={onDeleteItems}
                    />
                  </div>
                ) : (
                  <div className="mx-auto max-w-[39rem]">
                    <ItemGroups
                      items={sorted}
                      layout={layout}
                      selectedId={selectedId}
                      grouped={layout === "list" && sort.id === "predicted" && !sort.desc}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function ItemsSkeleton({ layout }: { layout: TrackedLayout }) {
  return (
    <div className="mx-auto w-full max-w-2xl p-6">
      {layout === "gallery" ? (
        <GallerySkeleton />
      ) : (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-2xl" />
          ))}
        </div>
      )}
    </div>
  );
}
