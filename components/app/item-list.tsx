"use client";

import { ApproxPrimary } from "./approx-primary";
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { ChevronDown, List as ListIcon, Maximize2, Repeat } from "lucide-react";
import { type Item, type ItemType, TYPE_META, formatPrice } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { ItemIcon } from "./item-icon";
import { ItemLink } from "./item-link";
import { EstimatedBadge } from "./item-detail-shared";
import { DueChip } from "./due-chip";
import { formatInterval } from "@/lib/interval";

// Shared item list/table presentation - used identically by the Items tab
// and the Overview tab (which is meant to inherit Items' list behavior
// permanently), so it lives here instead of being duplicated per page.

export type ItemsViewMode = "list" | "table";

// Table needs width for its columns, so the toggle only exists from md up;
// narrower screens always get the list.
export function ItemsViewToggle({
  view,
  onChange,
}: {
  view: ItemsViewMode;
  onChange: (view: ItemsViewMode) => void;
}) {
  const options = [
    { key: "list", label: "List view", Icon: ListIcon },
    { key: "table", label: "Expanded view", Icon: Maximize2 },
  ] as const;
  return (
    <div role="group" aria-label="View" className="hidden items-center rounded-full border border-border p-0.5 md:flex">
      {options.map(({ key, label, Icon }) => (
        <button
          key={key}
          type="button"
          aria-label={label}
          aria-pressed={view === key}
          onClick={() => onChange(key)}
          className={cn(
            "rounded-full p-1.5 transition-colors",
            view === key ? "bg-card text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </button>
      ))}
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
  const current = options.find((o) => o.key === value)?.label;
  // The pill is drawn by the wrapper; the native select lies invisibly over
  // it, reaching past it on touch for a 44px target without a bigger pill.
  return (
    <div className="relative flex min-w-0 items-center gap-1 rounded-full border border-border py-1 pl-3 pr-2 text-caption text-muted-foreground transition-colors hover:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring/50">
      <span className="truncate">{current}</span>
      <ChevronDown className="size-3.5 shrink-0 text-faint" aria-hidden />
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value as K)}
        className="absolute inset-0 cursor-pointer appearance-none opacity-0 pointer-coarse:-inset-y-2 focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.key} value={o.key} className="bg-surface text-foreground">
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

// The one row every item list uses (Home's due list, the Tracked list): the
// chip is the only trailing element, price and cadence sit muted under the
// name. Dividers start at the text, not the card edge, so icons read as one
// column. An ItemLink so a plain click opens the drawer and ctrl/cmd-click
// opens the standalone item page in a new tab.
export function ItemRow({ item, selected }: { item: Item; selected?: boolean }) {
  const inactive = item.lifecycle === "inactive";
  return (
    <li
      className={cn(
        "relative transition-colors hover:bg-raised",
        "not-first:before:absolute not-first:before:top-0 not-first:before:right-0 not-first:before:left-16 not-first:before:h-px not-first:before:bg-border",
        selected && "bg-raised ring-1 ring-inset ring-accent/50",
      )}
    >
      <ItemLink itemId={item.id} className="flex min-w-0 items-center gap-3 px-4 py-3 text-left">
        <ItemIcon item={item} size="md" className={cn(inactive && "opacity-50 grayscale")} />
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-subhead", inactive ? "text-muted-foreground" : "text-foreground")}>
            {item.name}
          </span>
          <span className="flex items-center truncate text-footnote text-muted-foreground">
            {item.price != null && (
              <>
                <span className={cn("tabular-nums", inactive && "line-through decoration-faint")}>
                  {formatPrice(item.price, item.currency)}
                </span>
                <span className="px-1">·</span>
              </>
            )}
            {formatInterval(item.avgIntervalDays)}
            <EstimatedBadge item={item} />
            {item.price != null && <ApproxPrimary amount={item.price} currency={item.currency} rate={item.primaryRate} className="ml-2" />}
          </span>
        </span>
        <span className="flex w-24 shrink-0 justify-end">
          <DueChip item={item} />
        </span>
      </ItemLink>
    </li>
  );
}

export function TypePill({ type }: { type: ItemType }) {
  const meta = TYPE_META[type];
  return (
    <span
      className="rounded-full px-2 py-0.5 text-caption2 capitalize"
      style={{
        backgroundColor: `color-mix(in oklab, ${meta.colorVar} 18%, transparent)`,
        color: meta.colorVar,
      }}
    >
      {meta.label}
    </span>
  );
}

export function EmptyState({
  onAdd,
  onClearFilter,
  filtered,
  className,
}: {
  onAdd: () => void;
  onClearFilter?: () => void;
  filtered: boolean;
  className?: string;
}) {
  return (
    <Empty className={cn("flex-1", className)}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Repeat />
        </EmptyMedia>
        <EmptyTitle>{filtered ? "Nothing with this tag yet" : "Add your first item"}</EmptyTitle>
      </EmptyHeader>
      <EmptyContent>
        {filtered ? (
          onClearFilter && (
            <Button variant="outline" size="lg" onClick={onClearFilter}>
              Clear filter
            </Button>
          )
        ) : (
          <Button size="lg" onClick={onAdd}>
            Add item
          </Button>
        )}
      </EmptyContent>
    </Empty>
  );
}
