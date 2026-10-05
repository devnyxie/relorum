"use client";

import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { useId } from "react";
import { ChevronDown, LayoutGrid, List as ListIcon, Repeat } from "lucide-react";
import { Area, AreaChart } from "recharts";
import {
  type Item,
  type DueTone,
  type ItemType,
  TYPE_META,
  agoLabel,
  dueStatus,
  formatPrice,
  itemCurrency,
  relativeLabel,
  shortDate,
  trackingLabel,
} from "@/lib/domain";
import { cn } from "@/lib/utils";
import { ItemIcon } from "./item-icon";
import { ItemLink } from "./item-link";
import { EstimatedBadge } from "./item-detail-shared";
import { Badge } from "@/components/ui/badge";
import { formatInterval } from "@/lib/interval";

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
    <div className="relative min-w-0">
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value as K)}
        className="max-w-full appearance-none truncate rounded-full border border-border bg-transparent py-1 pl-3 pr-7 max-md:py-2.5 text-caption text-muted-foreground transition-colors hover:text-foreground focus:outline-none"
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

// A quiet, axis-less price trend - GitHub-activity-graph-style filler for
// the blank space a row otherwise leaves between its text and its due
// date, not a chart meant to be read precisely. Fewer than two logged
// prices isn't enough to draw a real trend, so it falls back to a flat
// line at the item's current price - a brand-new or once-logged item then
// reads the same as a genuinely stable one, instead of blank space that
// looks broken next to rows that do have a line. Only a truly priceless
// item (no history, no stored price) renders nothing.
function PriceSparkline({ item }: { item: Pick<Item, "history" | "price"> }) {
  const gradientId = useId();
  const logged = item.history
    .filter((e): e is typeof e & { price: number } => e.price != null)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-10);
  const points = logged.length >= 2 ? logged : item.price != null ? [{ price: item.price }, { price: item.price }] : [];

  if (points.length < 2) return null;

  // pointer-events-none + activeDot=false: purely decorative, so hovering
  // it must not pop recharts' default active-point dot or eat the row's
  // own click target.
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

// One row of the shared compact list presentation - a type-colored left
// border (scan-by-type), the item's name/price/relative due date. Used
// both by the full sorted item list (list density) and by any "due
// soon"-style preview list, which used to each carry their own
// near-identical markup. An ItemLink so a plain click opens the drawer and
// ctrl/cmd-click opens the standalone item page in a new tab.
export function ItemRow({
  item,
  currency,
  selected,
}: {
  item: Item;
  currency: string;
  selected?: boolean;
}) {
  const rel = relativeLabel(item.predictedNext);
  const isSoon = rel === "today" || rel === "tomorrow";

  return (
    <li
      className={cn(
        "border-l-2 transition-colors hover:bg-raised",
        selected && "bg-raised ring-1 ring-inset ring-accent/50",
      )}
      style={{ borderLeftColor: TYPE_META[item.type].colorVar }}
    >
      <ItemLink
        itemId={item.id}
        className="flex min-w-0 items-center gap-3 px-4 py-2.5 text-left"
      >
        <ItemIcon item={item} size="md" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-footnote text-foreground">{item.name}</span>
          <span className="flex items-center truncate text-caption2 text-muted-foreground">
            {formatPrice(item.price, itemCurrency(item, currency))}
            <EstimatedBadge item={item} />
          </span>
        </span>
        <PriceSparkline item={item} />
        <span className="flex w-20 shrink-0 items-center justify-end">
          <span
            className={cn(
              "text-right text-caption tabular-nums",
              isSoon ? "text-accent" : "text-muted-foreground",
            )}
          >
            {rel}
          </span>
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

const DUE_BADGE: Record<DueTone, string> = {
  overdue: "bg-destructive/15 text-destructive",
  soon: "bg-accent/15 text-accent",
  ok: "bg-foreground/8 text-muted-foreground",
};

// The tile carries the type colour; a badge says when it is due and a thin bar
// along its foot shows how far through the cycle the item is.
export function ItemCard({
  item,
  currency,
  selected,
}: {
  item: Item;
  currency: string;
  selected?: boolean;
}) {
  const meta = TYPE_META[item.type];
  const due = dueStatus(item);

  return (
    <ItemLink
      itemId={item.id}
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-lg bg-card text-left ring-1 ring-foreground/10 transition-colors hover:bg-raised",
        selected && "ring-accent/50",
      )}
    >
      <div
        className="relative flex aspect-square items-center justify-center"
        style={{
          backgroundColor: `color-mix(in oklab, ${meta.colorVar} 8%, transparent)`,
        }}
      >
        <ItemIcon item={item} size="xl" />
        <Badge className={cn("absolute right-2 top-2 tabular-nums", DUE_BADGE[due.tone])}>{due.short}</Badge>
        <span className="absolute inset-x-0 bottom-0 h-1 bg-foreground/5">
          <span
            className="block h-full rounded-r-full"
            style={{ width: `${due.progress * 100}%`, backgroundColor: meta.colorVar }}
          />
        </span>
      </div>

      <div className="flex flex-col gap-0.5 p-3.5">
        <span className="truncate text-callout font-medium text-foreground">{item.name}</span>
        <span className="truncate text-footnote text-muted-foreground">
          {item.price != null && (
            <>
              <span className="tabular-nums">{formatPrice(item.price, itemCurrency(item, currency))}</span>
              {" · "}
            </>
          )}
          {formatInterval(item.avgIntervalDays)}
          <EstimatedBadge item={item} />
        </span>
      </div>
    </ItemLink>
  );
}

export function ItemsTable({
  items,
  currency,
  selectedId,
  onSelectItem,
}: {
  items: Item[];
  currency: string;
  selectedId?: string | null;
  onSelectItem: (id: string) => void;
}) {
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="border-b border-border text-left">
          <Th className="w-[40%]">Name</Th>
          <Th>Type</Th>
          <Th>Category</Th>
          <Th>Price</Th>
          <Th>Tracking</Th>
          <Th>Next predicted</Th>
          <Th>Last logged</Th>
          <Th>Trend</Th>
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
                "cursor-pointer border-b border-border transition-colors hover:bg-card",
                selected && "bg-card ring-1 ring-inset ring-accent/50",
              )}
            >
              <td className="px-6 py-2.5">
                <div className="flex items-center gap-3">
                  <ItemIcon item={item} size="sm" />
                  <span className="truncate text-footnote text-foreground">
                    {item.name}
                  </span>
                </div>
              </td>
              <td className="px-3 py-2.5">
                <TypePill type={item.type} />
              </td>
              <td className="px-3 py-2.5 text-caption text-muted-foreground">
                {item.category}
              </td>
              <td className="px-3 py-2.5 text-caption tabular-nums text-muted-foreground">
                {formatPrice(item.price, itemCurrency(item, currency))}
              </td>
              <td className="max-w-40 truncate px-3 py-2.5 text-caption text-muted-foreground">
                {trackingLabel(item)}
              </td>
              <td className="px-3 py-2.5 text-caption tabular-nums text-muted-foreground">
                {shortDate(item.predictedNext)}
                <EstimatedBadge item={item} />
              </td>
              <td className="px-3 py-2.5 text-caption text-muted-foreground">
                {hasHistory ? agoLabel(item.lastLogged) : "No history yet"}
              </td>
              <td className="px-3 py-2.5">
                <PriceSparkline item={item} />
              </td>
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
        "px-3 py-2 text-caption2 font-medium uppercase tracking-widest text-faint first:px-6",
        className,
      )}
    >
      {children}
    </th>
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
        <EmptyTitle>{filtered ? "Nothing in this category yet" : "Add your first item"}</EmptyTitle>
      </EmptyHeader>
      <EmptyContent>
        {filtered ? (
          onClearFilter && (
            <Button variant="outline" className="h-11" onClick={onClearFilter}>
              Clear filter
            </Button>
          )
        ) : (
          <Button className="h-11" onClick={onAdd}>
            Add item
          </Button>
        )}
      </EmptyContent>
    </Empty>
  );
}
