"use client";

import { ApproxPrimary } from "./approx-primary";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { Repeat } from "lucide-react";
import { type Item, type ItemType, TYPE_META, formatPrice } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { ItemIcon } from "./item-icon";
import { ItemLink } from "./item-link";
import { EstimatedBadge } from "./estimated-badge";
import { DueChip } from "./due-chip";
import { formatInterval } from "@/lib/interval";

// Shared item list/table presentation - used identically by the Items tab
// and the Overview tab (which is meant to inherit Items' list behavior
// permanently), so it lives here instead of being duplicated per page.

// The one row every item list uses (Home's due list, the Tracked list): the
// chip is the only trailing element, price and cadence sit muted under the
// name. Dividers start at the text, not the card edge, so icons read as one
// column. An ItemLink so a plain click opens the drawer and ctrl/cmd-click
// opens the standalone item page in a new tab.
export function ItemRow({ item, selected }: { item: Item; selected?: boolean }) {
  const ended = item.lifecycle === "ended";
  return (
    <li
      className={cn(
        "relative transition-colors hover:bg-raised",
        "not-first:before:absolute not-first:before:top-0 not-first:before:right-0 not-first:before:left-16 not-first:before:h-px not-first:before:bg-border",
        selected && "bg-raised ring-1 ring-inset ring-accent/50",
      )}
    >
      <ItemLink itemId={item.id} className="flex min-w-0 items-center gap-3 px-4 py-3 text-left">
        <ItemIcon item={item} size="md" className={cn(ended && "opacity-50 grayscale")} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className={cn("truncate text-subhead", ended ? "text-muted-foreground" : "text-foreground")}>{item.name}</span>
            <ToCheckBadge item={item} />
          </span>
          <span className="flex items-center truncate text-footnote text-muted-foreground">
            {item.price != null && (
              <>
                <span className={cn("tabular-nums", ended && "line-through decoration-faint")}>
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

// Bank charges the item isn't sure about.
export function ToCheckBadge({ item }: { item: Item }) {
  const count = item.questions.length;
  if (count === 0) return null;
  return (
    <span
      className="shrink-0 rounded-full bg-accent/12 px-1.5 text-caption2 font-medium tabular-nums text-accent"
      title={`${count} bank ${count === 1 ? "charge" : "charges"} to check`}
    >
      {count} to check
    </span>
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
        <EmptyTitle>{filtered ? "Nothing with this tag yet" : "Track what repeats"}</EmptyTitle>
        {!filtered && (
          <EmptyDescription>
            Rent, bills, subscriptions, anything you pay again and again. Each one shows when it&apos;s due and what it
            costs a month.
          </EmptyDescription>
        )}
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
            Track a payment
          </Button>
        )}
      </EmptyContent>
    </Empty>
  );
}
