"use client";

import { useState, useMemo } from "react";
import {
  LayoutGrid,
  List as ListIcon,
  ShoppingBag,
  CreditCard,
  Package,
  Bell,
  Repeat,
  ChevronDown,
  type LucideIcon,
} from "lucide-react";
import {
  type Item,
  type ItemType,
  TYPE_META,
  fromISO,
  shortDate,
  agoLabel,
} from "@/lib/jinsei";
import { cn } from "@/lib/utils";
import { AnimatedChart } from "../abui/animatedChart";

// Same type->icon resolution used by the detail panel header.
const TYPE_ICON: Record<ItemType, LucideIcon> = {
  consumable: ShoppingBag,
  subscription: CreditCard,
  durable: Package,
  obligation: Bell,
};

type Density = "grid" | "list";
type SortKey = "name" | "category" | "type" | "predicted" | "added";

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "name", label: "Name" },
  { key: "category", label: "Category" },
  { key: "type", label: "Type" },
  { key: "predicted", label: "Next predicted date" },
  { key: "added", label: "Recently added" },
];

function generateTypeChartData(items: Item[]) {
  const typeCounts = new Map<string, number>();

  items.forEach((item) => {
    typeCounts.set(item.type, (typeCounts.get(item.type) ?? 0) + 1);
  });

  const total = items.length || 1;

  return Array.from(typeCounts.entries()).map(([type, count]) => ({
    title: type.charAt(0).toUpperCase() + type.slice(1), // Capitalize first letter
    value: Math.round((count / total) * 100),
    appendString: "%",
  }));
}

export function OverviewView({
  items,
  filter,
  onSelectItem,
  onAdd,
  hasItems,
}: {
  items: Item[];
  filter: string | null;
  onSelectItem: (id: string) => void;
  onAdd: () => void;
  hasItems: boolean;
}) {
  const [density, setDensity] = useState<Density>("grid");
  const [sort, setSort] = useState<SortKey>("name");

  const sorted = useMemo(() => {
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
            a.item.type.localeCompare(b.item.type) ||
            a.item.name.localeCompare(b.item.name)
          );
        case "predicted":
          return (
            fromISO(a.item.predictedNext).getTime() -
            fromISO(b.item.predictedNext).getTime()
          );
        case "added":
          return b.index - a.index;
        default:
          return a.item.name.localeCompare(b.item.name);
      }
    });
    return list.map((entry) => entry.item);
  }, [items, sort]);

  return (
    <main className="relative flex min-w-0 flex-1 flex-col bg-background">
      {/* Top bar — reuses the calendar top bar container/spacing */}
      <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
        <h1 className="text-[18px] font-medium tracking-tight text-foreground">
          Overview
        </h1>

        <div className="flex items-center gap-3">
          {/* Density toggle */}
          <div className="flex items-center rounded-full border border-border p-0.5">
            <button
              type="button"
              aria-label="Grid view"
              aria-pressed={density === "grid"}
              onClick={() => setDensity("grid")}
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
              onClick={() => setDensity("list")}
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

          {/* Sort dropdown */}
          <div className="relative">
            <select
              aria-label="Sort items"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
              className="appearance-none rounded-full border border-border bg-transparent py-1 pl-3 pr-7 text-[12px] text-muted-foreground transition-colors hover:text-foreground focus:outline-none"
            >
              {SORT_OPTIONS.map((o) => (
                <option
                  key={o.key}
                  value={o.key}
                  className="bg-surface text-foreground"
                >
                  {o.label}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
          </div>
        </div>
      </div>

      <div className="h-60 w-full">
        {useMemo(() => {
          const chartData = generateTypeChartData(items);
          const maxValue = Math.max(1, ...chartData.map((d) => d.value));
          return (
            <AnimatedChart
              className="h-full w-full border-0 border-b"
              valueClassName="text-sm text-muted-foreground"
              columns={chartData}
              maxValue={maxValue}
              restartOnDataChange={true}
            />
          );
        }, [items])}
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-auto">
        {!hasItems ? (
          <OverviewEmptyState onAdd={onAdd} filtered={Boolean(filter)} />
        ) : density === "grid" ? (
          <div
            className="grid gap-4 p-6"
            style={{
              gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
            }}
          >
            {sorted.map((item) => (
              <OverviewCard
                key={item.id}
                item={item}
                onClick={() => onSelectItem(item.id)}
              />
            ))}
          </div>
        ) : (
          <OverviewTable items={sorted} onSelectItem={onSelectItem} />
        )}
      </div>
    </main>
  );
}

function TypePill({ type }: { type: ItemType }) {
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

function OverviewCard({ item, onClick }: { item: Item; onClick: () => void }) {
  const meta = TYPE_META[item.type];
  const Icon = TYPE_ICON[item.type];
  const hasHistory = item.history.length > 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col overflow-hidden rounded-md border border-border text-left transition-colors hover:bg-card"
    >
      {/* Square image area — falls back to the type icon (no image set) */}
      <div
        className="flex aspect-square items-center justify-center border-b border-border"
        style={{
          backgroundColor: `color-mix(in oklab, ${meta.colorVar} 10%, transparent)`,
        }}
      >
        <Icon className="h-8 w-8" style={{ color: meta.colorVar }} />
      </div>

      <div className="flex flex-col gap-1.5 p-3">
        <span className="truncate text-[13px] text-foreground">
          {item.name}
        </span>
        <div className="flex items-center">
          <TypePill type={item.type} />
        </div>
        <span className="text-[11px] text-faint">
          {hasHistory ? shortDate(item.predictedNext) : "No history yet"}
        </span>
      </div>
    </button>
  );
}

function OverviewTable({
  items,
  onSelectItem,
}: {
  items: Item[];
  onSelectItem: (id: string) => void;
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
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          const meta = TYPE_META[item.type];
          const Icon = TYPE_ICON[item.type];
          const hasHistory = item.history.length > 0;
          return (
            <tr
              key={item.id}
              onClick={() => onSelectItem(item.id)}
              className="cursor-pointer border-b border-border transition-colors hover:bg-card"
            >
              <td className="px-6 py-2.5">
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
                    style={{
                      backgroundColor: `color-mix(in oklab, ${meta.colorVar} 14%, transparent)`,
                    }}
                  >
                    <Icon
                      className="h-3.5 w-3.5"
                      style={{ color: meta.colorVar }}
                    />
                  </span>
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
                {hasHistory ? shortDate(item.predictedNext) : "—"}
              </td>
              <td className="px-3 py-2.5 text-[12px] text-muted-foreground">
                {hasHistory ? agoLabel(item.lastLogged) : "No history yet"}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Th({
  children,
  className,
}: {
  children: React.ReactNode;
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

// Mirrors the calendar's empty state copy/icon, centered in the overview area.
function OverviewEmptyState({
  onAdd,
  filtered,
}: {
  onAdd: () => void;
  filtered: boolean;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-6">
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
