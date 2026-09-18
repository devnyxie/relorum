"use client";

import { ArrowUpRight, ChevronDown, LayoutGrid, List as ListIcon, Repeat } from "lucide-react";
import {
  type Item,
  type ItemType,
  TYPE_META,
  agoLabel,
  isOutOfStock,
  relativeLabel,
  shortDate,
  subscriptionRenewalLocked,
} from "@/lib/domain";
import { cn } from "@/lib/utils";
import { ItemIcon } from "./item-icon";

// Shared item grid/table presentation - used identically by the Items tab
// and the Overview tab (which is meant to inherit Items' list behavior
// permanently), so it lives here instead of being duplicated per page.

export type Density = "grid" | "list";

export function DensityToggle({
  density,
  onChange,
}: {
  density: Density;
  onChange: (density: Density) => void;
}) {
  return (
    <div className="flex items-center rounded-full border border-border p-0.5">
      <button
        type="button"
        aria-label="Grid view"
        aria-pressed={density === "grid"}
        onClick={() => onChange("grid")}
        className={cn(
          "rounded-full p-1.5 transition-colors",
          density === "grid"
            ? "bg-card text-foreground"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <LayoutGrid className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        aria-label="List view"
        aria-pressed={density === "list"}
        onClick={() => onChange("list")}
        className={cn(
          "rounded-full p-1.5 transition-colors",
          density === "list"
            ? "bg-card text-foreground"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        <ListIcon className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function SortSelect<K extends string>({
  value,
  options,
  onChange,
  ariaLabel = "Sort items",
}: {
  value: K;
  options: { key: K; label: string }[];
  onChange: (key: K) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="relative">
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value as K)}
        className="appearance-none rounded-full border border-border bg-transparent py-1 pl-3 pr-7 text-[12px] text-muted-foreground transition-colors hover:text-foreground focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.key} value={o.key} className="bg-surface text-foreground">
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
    </div>
  );
}

// One row of the shared compact list presentation - a type-colored left
// border (scan-by-type), the item's name/category/relative due date, and
// an inline Log action. Used both by the full sorted item list (list
// density) and by any "due soon"-style preview list, which used to each
// carry their own near-identical markup.
export function ItemRow({
  item,
  selected,
  onSelect,
  onLog,
}: {
  item: Item;
  selected?: boolean;
  onSelect: () => void;
  onLog: () => void;
}) {
  const rel = relativeLabel(item.predictedNext);
  const isSoon = rel === "today" || rel === "tomorrow";
  // Either linking mechanism (one series, or a category/merchant/keyword
  // binding) derives history/cadence/price live from real transactions -
  // detail-panel.tsx already hides manual Log entirely for these; this row
  // had no equivalent check, so a linked item's Log button looked
  // available (and, for non-subscription types, actually was clickable).
  const isLinked = item.bankLinked || !!item.binding;

  return (
    <li
      className={cn(
        "flex items-center gap-3 border-l-2 px-4 py-2.5",
        selected && "bg-card ring-1 ring-inset ring-accent/50",
      )}
      style={{ borderLeftColor: TYPE_META[item.type].colorVar }}
    >
      <button
        type="button"
        onClick={onSelect}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <ItemIcon item={item} size="md" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] text-foreground">{item.name}</span>
          <span className="block truncate text-[11px] text-muted-foreground">
            {item.category}
          </span>
        </span>
        <span
          className={cn(
            "shrink-0 text-[12px] tabular-nums",
            isSoon ? "text-accent" : "text-muted-foreground",
          )}
        >
          {rel}
        </span>
      </button>
      <button
        type="button"
        onClick={onLog}
        disabled={isLinked || subscriptionRenewalLocked(item) || isOutOfStock(item)}
        title={
          isLinked
            ? "Tracked automatically from linked bank payments"
            : subscriptionRenewalLocked(item)
              ? `Next renewal available ${shortDate(item.predictedNext)}`
              : isOutOfStock(item)
                ? "Out of stock - log a purchase first"
                : undefined
        }
        className="shrink-0 rounded-md border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
      >
        Log
      </button>
    </li>
  );
}

export function TypePill({ type }: { type: ItemType }) {
  const meta = TYPE_META[type];
  return (
    <span
      className="rounded-full px-2 py-0.5 text-[11px] capitalize"
      style={{
        backgroundColor: `color-mix(in oklab, ${meta.colorVar} 18%, transparent)`,
        color: meta.colorVar,
      }}
    >
      {meta.label}
    </span>
  );
}

export function ItemCard({
  item,
  selected,
  onClick,
  onOpenFull,
}: {
  item: Item;
  selected?: boolean;
  onClick: () => void;
  onOpenFull?: () => void;
}) {
  const meta = TYPE_META[item.type];

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-lg border text-left transition-colors hover:bg-card",
        selected ? "border-accent bg-card" : "border-border",
      )}
    >
      {onOpenFull && (
        <span
          role="button"
          tabIndex={0}
          aria-label="Open in full"
          onClick={(e) => {
            e.stopPropagation();
            onOpenFull();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.stopPropagation();
              e.preventDefault();
              onOpenFull();
            }
          }}
          className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface/90 text-muted-foreground opacity-0 shadow-sm backdrop-blur-sm transition-opacity hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100"
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
        </span>
      )}

      <div
        className="flex aspect-square items-center justify-center border-b border-border"
        style={{
          backgroundColor: `color-mix(in oklab, ${meta.colorVar} 8%, transparent)`,
        }}
      >
        <ItemIcon item={item} size="xl" />
      </div>

      <div className="flex flex-col gap-1.5 p-3">
        <span className="truncate text-[13px] text-foreground">
          {item.name}
        </span>
        <div className="flex items-center">
          <TypePill type={item.type} />
        </div>
        <span className="text-[11px] text-faint">{shortDate(item.predictedNext)}</span>
      </div>
    </button>
  );
}

export function ItemsTable({
  items,
  selectedId,
  onSelectItem,
  onOpenFull,
}: {
  items: Item[];
  selectedId?: string | null;
  onSelectItem: (id: string) => void;
  onOpenFull?: (id: string) => void;
}) {
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="border-b border-border text-left">
          <Th className="w-[40%]">Name</Th>
          <Th>Type</Th>
          <Th>Category</Th>
          <Th>Next predicted</Th>
          <Th>Last logged</Th>
          {onOpenFull && <Th className="w-8" />}
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          const hasHistory = item.history.length > 0;
          const selected = item.id === selectedId;
          return (
            <tr
              key={item.id}
              onClick={() => onSelectItem(item.id)}
              className={cn(
                "group cursor-pointer border-b border-border transition-colors hover:bg-card",
                selected && "bg-card ring-1 ring-inset ring-accent/50",
              )}
            >
              <td className="px-6 py-2.5">
                <div className="flex items-center gap-3">
                  <ItemIcon item={item} size="sm" />
                  <span className="truncate text-[13px] text-foreground">
                    {item.name}
                  </span>
                </div>
              </td>
              <td className="px-3 py-2.5">
                <TypePill type={item.type} />
              </td>
              <td className="px-3 py-2.5 text-[12px] text-muted-foreground">
                {item.category}
              </td>
              <td className="px-3 py-2.5 text-[12px] tabular-nums text-muted-foreground">
                {shortDate(item.predictedNext)}
              </td>
              <td className="px-3 py-2.5 text-[12px] text-muted-foreground">
                {hasHistory ? agoLabel(item.lastLogged) : "No history yet"}
              </td>
              {onOpenFull && (
                <td className="px-3 py-2.5">
                  <button
                    type="button"
                    aria-label="Open in full"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenFull(item.id);
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function Th({
  children,
  className,
}: {
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <th
      className={cn(
        "px-3 py-2 text-[10px] font-medium uppercase tracking-widest text-faint first:px-6",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function EmptyState({
  onAdd,
  filtered,
  className,
}: {
  onAdd: () => void;
  filtered: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-1 flex-col items-center justify-center gap-4 px-6", className)}>
      <span className="flex h-12 w-12 items-center justify-center rounded-full border border-border">
        <Repeat className="h-5 w-5 text-faint" />
      </span>
      <p className="text-[14px] text-muted-foreground">
        {filtered ? "Nothing in this category yet" : "Add your first item"}
      </p>
      {!filtered && (
        <button
          type="button"
          onClick={onAdd}
          className="rounded-md bg-accent px-4 py-2 text-[13px] font-medium text-accent-foreground transition-opacity hover:opacity-90"
        >
          Add item
        </button>
      )}
    </div>
  );
}
