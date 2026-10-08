"use client";

import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { useId } from "react";
import { ChevronDown, List as ListIcon, Maximize2, Repeat } from "lucide-react";
import { Area, AreaChart } from "recharts";
import {
  type Item,
  type ItemType,
  TYPE_META,
  agoLabel,
  formatPrice,
  shortDate,
  trackingLabel,
} from "@/lib/domain";
import { cn } from "@/lib/utils";
import { ItemIcon } from "./item-icon";
import { ItemLink } from "./item-link";
import { EstimatedBadge } from "./item-detail-shared";
import { DueChip } from "./due-chip";
import { TagChip } from "./tag-chip";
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

// The one row every item list uses (Home's due list, the Tracked list): the
// chip is the only trailing element, price and cadence sit muted under the
// name. Dividers start at the text, not the card edge, so icons read as one
// column. An ItemLink so a plain click opens the drawer and ctrl/cmd-click
// opens the standalone item page in a new tab.
export function ItemRow({
  item,
  currency,
  selected,
}: {
  item: Item;
  currency: string;
  selected?: boolean;
}) {
  return (
    <li
      className={cn(
        "relative transition-colors hover:bg-raised",
        "not-first:before:absolute not-first:before:top-0 not-first:before:right-0 not-first:before:left-16 not-first:before:h-px not-first:before:bg-border",
        selected && "bg-raised ring-1 ring-inset ring-accent/50",
      )}
    >
      <ItemLink itemId={item.id} className="flex min-w-0 items-center gap-3 px-4 py-3 text-left">
        <ItemIcon item={item} size="md" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-subhead text-foreground">{item.name}</span>
          <span className="flex items-center truncate text-footnote text-muted-foreground">
            {item.price != null && (
              <>
                <span className="tabular-nums">{formatPrice(item.price, currency)}</span>
                <span className="px-1">·</span>
              </>
            )}
            {formatInterval(item.avgIntervalDays)}
            <EstimatedBadge item={item} />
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
          <Th className="w-[30%]">Name</Th>
          <Th>Type</Th>
          <Th>Tags</Th>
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
              <td className="px-3 py-2.5">
                <span className="flex flex-wrap gap-1">
                  {item.tags.map((tag) => (
                    <TagChip key={tag.id} tag={tag} />
                  ))}
                </span>
              </td>
              <td className="px-3 py-2.5 text-caption tabular-nums text-muted-foreground">
                {formatPrice(item.price, currency)}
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
        <EmptyTitle>{filtered ? "Nothing with this tag yet" : "Add your first item"}</EmptyTitle>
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
