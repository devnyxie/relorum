"use client";

import { ApproxPrimary } from "./approx-primary";
import { useEffect, useId, useMemo, useState } from "react";
import { functionalUpdate, type RowSelectionState, type SortingState, type Updater } from "@tanstack/react-table";
import { Download, Loader2, Trash2, X } from "lucide-react";
import { Area, AreaChart } from "recharts";
import { toast } from "sonner";
import { DataTable, type DataTableColumn } from "@/components/app/data-table/data-table";
import { Button } from "@/components/ui/button";
import { TYPE_META, agoLabel, dueChip, formatPrice, scheduleDate, shortDate, inPrimary, trackingLabel, type Item } from "@/lib/domain";
import { downloadCsv, toCsv } from "@/lib/csv";
import { DEFAULT_ITEM_SORT, type ItemSort, type ItemSortId } from "@/lib/item-sort";
import { useConfirm } from "@/lib/use-confirm";
import { EstimatedBadge } from "./item-detail-shared";
import { ItemIcon } from "./item-icon";
import { TagChip } from "./tag-chip";
import { TypePill } from "./item-list";

function itemColumns(onOpenItem: (id: string) => void): DataTableColumn<Item>[] {
  return [
    {
      id: "name",
      header: "Name",
      accessorFn: (item) => item.name,
      meta: { headerClassName: "w-[28%]" },
      // Stretched over the whole row (the <tr> is relative), so the row is
      // one real button without giving up table semantics.
      cell: ({ row }) => (
        <button
          type="button"
          onClick={() => onOpenItem(row.original.id)}
          className="flex max-w-full items-center gap-3 text-left outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          <ItemIcon item={row.original} size="sm" />
          <span className="truncate text-footnote text-foreground">{row.original.name}</span>
        </button>
      ),
    },
    {
      id: "type",
      header: "Type",
      accessorFn: (item) => item.type,
      cell: ({ row }) => <TypePill type={row.original.type} />,
    },
    {
      id: "tags",
      header: "Tags",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="flex flex-wrap gap-1">
          {row.original.tags.map((tag) => (
            <TagChip key={tag.id} tag={tag} />
          ))}
        </span>
      ),
    },
    {
      id: "price",
      header: "Price",
      // Sorted across currencies by what it is in the primary currency.
      accessorFn: (item) => (item.price == null ? null : (inPrimary(item, item.price) ?? null)),
      meta: { cellClassName: "text-caption tabular-nums text-muted-foreground" },
      cell: ({ row }) => (
        <>
          {formatPrice(row.original.price, row.original.currency)}
          {row.original.price != null && (
            <ApproxPrimary amount={row.original.price} currency={row.original.currency} rate={row.original.primaryRate} className="ml-1.5" />
          )}
        </>
      ),
    },
    {
      id: "tracking",
      header: "Tracking",
      enableSorting: false,
      meta: { cellClassName: "max-w-40 truncate text-caption text-muted-foreground" },
      cell: ({ row }) => trackingLabel(row.original),
    },
    {
      id: "predicted",
      header: "Next predicted",
      accessorFn: (item) => scheduleDate(item),
      meta: { cellClassName: "text-caption tabular-nums text-muted-foreground" },
      cell: ({ row }) =>
        row.original.predictedNext === null ? (
          dueChip(row.original).label
        ) : (
          <>
            {shortDate(row.original.predictedNext)}
            <EstimatedBadge item={row.original} />
          </>
        ),
    },
    {
      id: "lastLogged",
      header: "Last logged",
      accessorFn: (item) => item.lastLogged,
      meta: { cellClassName: "text-caption text-muted-foreground" },
      cell: ({ row }) => (row.original.history.length > 0 ? agoLabel(row.original.lastLogged) : "No history yet"),
    },
    {
      id: "trend",
      header: "Trend",
      enableSorting: false,
      cell: ({ row }) => <PriceSparkline item={row.original} />,
    },
  ];
}

function exportCsv(items: Item[]) {
  const csv = toCsv(
    ["Name", "Type", "Tags", "Price", "Currency", "Tracking", "Next predicted", "Last logged"],
    items.map((item) => [
      item.name,
      TYPE_META[item.type].label,
      item.tags.map((t) => t.name).join("; "),
      item.price ?? null,
      item.currency,
      trackingLabel(item),
      item.predictedNext,
      item.history.length > 0 ? item.lastLogged : null,
    ]),
  );
  downloadCsv(`relorum-items-${new Date().toISOString().slice(0, 10)}.csv`, csv);
}

export function ItemsTable({
  items,
  sort,
  onSortChange,
  selectedId,
  onOpenItem,
  onDeleteItems,
}: {
  items: Item[];
  sort: ItemSort;
  onSortChange: (sort: ItemSort) => void;
  selectedId?: string | null;
  onOpenItem: (id: string) => void;
  onDeleteItems: (ids: string[]) => Promise<number | null>;
}) {
  const columns = useMemo(() => itemColumns(onOpenItem), [onOpenItem]);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [deleting, setDeleting] = useState(false);
  const { confirm, dialog } = useConfirm();

  // Selection never outlives the rows it points at (deleted, filtered away).
  useEffect(() => {
    const visible = new Set(items.map((i) => i.id));
    setRowSelection((prev) => {
      const kept = Object.fromEntries(Object.entries(prev).filter(([id]) => visible.has(id)));
      return Object.keys(kept).length === Object.keys(prev).length ? prev : kept;
    });
  }, [items]);

  const sorting: SortingState = [{ id: sort.id, desc: sort.desc }];
  function handleSortingChange(updater: Updater<SortingState>) {
    const [next] = functionalUpdate(updater, sorting);
    onSortChange(next ? { id: next.id as ItemSortId, desc: next.desc } : DEFAULT_ITEM_SORT);
  }

  const selected = items.filter((i) => rowSelection[i.id]);

  async function handleDelete() {
    const count = selected.length;
    const confirmed = await confirm({
      title: `Delete ${count} item${count === 1 ? "" : "s"}?`,
      description: "Their history goes with them. Bills they followed go back to your suggestions.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!confirmed) return;
    setDeleting(true);
    const deleted = await onDeleteItems(selected.map((i) => i.id));
    setDeleting(false);
    if (deleted !== null) {
      setRowSelection({});
      toast.success(`Deleted ${deleted} item${deleted === 1 ? "" : "s"}`);
    }
  }

  return (
    <div className="relative">
      {dialog}
      <DataTable
        data={items}
        columns={columns}
        getRowId={(item) => item.id}
        sorting={sorting}
        onSortingChange={handleSortingChange}
        rowSelection={rowSelection}
        onRowSelectionChange={setRowSelection}
        activeRowId={selectedId}
      />
      {selected.length > 0 && (
        <div className="sticky bottom-4 z-20 mt-4 flex justify-center px-6">
          <div
            role="toolbar"
            aria-label="Selected items"
            className="flex items-center gap-1 rounded-full bg-popover p-1.5 pl-4 shadow-lg ring-1 ring-foreground/10 animate-in fade-in slide-in-from-bottom-2"
          >
            <span className="pr-2 text-footnote tabular-nums text-foreground">{selected.length} selected</span>
            <Button variant="ghost" size="sm" onClick={() => exportCsv(selected)}>
              <Download />
              Export CSV
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive"
              disabled={deleting}
              onClick={handleDelete}
            >
              {deleting ? <Loader2 className="animate-spin" /> : <Trash2 />}
              Delete
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Clear selection" onClick={() => setRowSelection({})}>
              <X />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// A quiet, axis-less price trend - filler for the space a row otherwise
// leaves, not a chart meant to be read precisely. Fewer than two logged
// prices falls back to a flat line at the current price, so a new item reads
// like a stable one rather than a gap that looks broken.
function PriceSparkline({ item }: { item: Pick<Item, "history" | "price"> }) {
  const gradientId = useId();
  const logged = item.history
    .filter((e): e is typeof e & { price: number } => e.price != null)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-10);
  const points = logged.length >= 2 ? logged : item.price != null ? [{ price: item.price }, { price: item.price }] : [];

  if (points.length < 2) return null;

  return (
    <div className="pointer-events-none shrink-0">
      <AreaChart width={72} height={28} data={points} margin={{ top: 3, right: 0, bottom: 3, left: 0 }}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--muted-foreground)" stopOpacity={0.35} />
            <stop offset="45%" stopColor="var(--muted-foreground)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area
          type="monotone"
          dataKey="price"
          stroke="var(--muted-foreground)"
          strokeWidth={1.25}
          fill={`url(#${gradientId})`}
          isAnimationActive={false}
          activeDot={false}
        />
      </AreaChart>
    </div>
  );
}
