"use client";

import { useMemo, useState } from "react";
import { Clock } from "lucide-react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  type Item,
  type MonthlySpend,
  dueWithinDays,
  formatPrice,
  fromISO,
  monthlyEquivalent,
  monthlySpendByType,
  upcoming,
} from "@/lib/domain";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { pickGreeting } from "@/lib/greeting";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DensityToggle,
  EmptyState,
  ItemCard,
  ItemRow,
  ItemsTable,
  SortSelect,
  type Density,
} from "./item-list";
import { ItemsChartsRow } from "./items-insights";

type SortKey = "predicted" | "name" | "category" | "type" | "added";

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "predicted", label: "Next predicted date" },
  { key: "name", label: "Name" },
  { key: "category", label: "Category" },
  { key: "type", label: "Type" },
  { key: "added", label: "Recently added" },
];

function sortItems(items: Item[], sort: SortKey): Item[] {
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

interface OverviewStats {
  monthlySpend: number;
  monthlyByType: MonthlySpend[];
  dueThisWeek: number;
  dueSoon: Item[];
}

function useOverviewStats(items: Item[]): OverviewStats {
  return useMemo(
    () => ({
      monthlySpend: items.reduce((sum, i) => sum + monthlyEquivalent(i), 0),
      monthlyByType: monthlySpendByType(items, 6),
      dueThisWeek: dueWithinDays(items, 7),
      dueSoon: upcoming(items, 8),
    }),
    [items],
  );
}

type Tab = "due" | "items" | "breakdown";

const TABS: { key: Tab; label: string }[] = [
  { key: "due", label: "Due & upcoming" },
  { key: "items", label: "All items" },
  { key: "breakdown", label: "Breakdown" },
];

const spendChartConfig: ChartConfig = {
  total: { label: "Total spend", color: "var(--accent)" },
};

function MonthlySpendChart({ data }: { data: MonthlySpend[] }) {
  const chartData = data.map((m) => ({ label: m.label, total: m.total }));

  return (
    <ChartContainer config={spendChartConfig} className="aspect-auto h-[180px] w-full">
      <LineChart data={chartData} margin={{ left: 16, right: 16, top: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
        <YAxis hide domain={["dataMin - 60", "dataMax + 60"]} />
        <ChartTooltip content={<ChartTooltipContent indicator="line" />} />
        <Line
          dataKey="total"
          type="monotone"
          stroke="var(--color-total)"
          strokeWidth={2}
          dot={{ r: 3, fill: "var(--color-total)", strokeWidth: 0 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartContainer>
  );
}

function DueList({
  items,
  selectedId,
  onSelectItem,
  onLog,
}: {
  items: Item[];
  selectedId?: string | null;
  onSelectItem: (id: string) => void;
  onLog: (id: string) => void;
}) {
  return (
    <div className="rounded-xl border border-border">
      <h2 className="border-b border-border px-4 py-3 text-[11px] font-medium uppercase tracking-widest text-faint">
        Due soon
      </h2>
      {items.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-faint">Nothing due soon</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((item) => (
            <ItemRow
              key={item.id}
              item={item}
              selected={item.id === selectedId}
              onSelect={() => onSelectItem(item.id)}
              onLog={() => onLog(item.id)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

// One slim sticky bar keeps the number that matters most always in view;
// Due / Items / Breakdown are full-width tabs below it rather than columns
// competing for space.
export function OverviewView({
  items,
  loading,
  filter,
  selectedId,
  onSelectItem,
  onLog,
  onAdd,
  hasItems,
}: {
  items: Item[];
  loading: boolean;
  filter: string | null;
  selectedId?: string | null;
  onSelectItem: (id: string) => void;
  onLog: (id: string) => void;
  onAdd: () => void;
  hasItems: boolean;
}) {
  const { user } = useAuth();
  const currency = user?.currency || "USD";

  const [tab, setTab] = useState<Tab>("due");
  const [density, setDensity] = useState<Density>("grid");
  const [sort, setSort] = useState<SortKey>("predicted");
  const stats = useOverviewStats(items);
  const sorted = useMemo(() => sortItems(items, sort), [items, sort]);
  // Picked once per mount (not on every render, or the text would jump
  // around while the page stays open) - recomputes if the user object
  // arrives after the initial render (auth loads async).
  const greeting = useMemo(
    () => pickGreeting(new Date().getHours(), user?.first_name),
    [user?.first_name],
  );
  const filtered = Boolean(filter);

  return (
    <main className="relative flex min-w-0 flex-1 flex-col bg-background">
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-raised/40 px-6 py-3">
        <span className="text-[13px] text-muted-foreground">{greeting}</span>
        <span className="mx-1 hidden h-4 w-px bg-border sm:block" />
        <span className="text-[20px] font-semibold leading-none tabular-nums text-foreground">
          {formatPrice(stats.monthlySpend, currency)}
        </span>
        <span className="text-[12px] text-muted-foreground">monthly recurring</span>
        <span className="mx-1 hidden h-4 w-px bg-border sm:block" />
        <span className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <Clock className="h-3.5 w-3.5 text-accent" />
          {stats.dueThisWeek} due this week
        </span>
      </div>

      <div className="flex shrink-0 gap-1 border-b border-border px-4">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            aria-current={tab === key ? "page" : undefined}
            className={cn(
              "border-b-2 px-3 py-2.5 text-[13px] transition-colors",
              tab === key
                ? "border-accent text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <OverviewSkeleton />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-6 animate-fade-in">
          {!hasItems && tab === "items" ? (
            <EmptyState onAdd={onAdd} filtered={filtered} className="h-full" />
          ) : tab === "due" ? (
            <div className="mx-auto flex max-w-2xl flex-col gap-6">
              <DueList
                items={stats.dueSoon}
                selectedId={selectedId}
                onSelectItem={onSelectItem}
                onLog={onLog}
              />
              <div className="rounded-xl border border-border">
                <h2 className="border-b border-border px-4 py-3 text-[11px] font-medium uppercase tracking-widest text-faint">
                  Monthly spend trend
                </h2>
                <div className="p-4">
                  <MonthlySpendChart data={stats.monthlyByType} />
                </div>
              </div>
            </div>
          ) : tab === "items" ? (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-widest text-faint">
                  {sorted.length} items
                </span>
                <div className="flex items-center gap-2">
                  <SortSelect value={sort} options={SORT_OPTIONS} onChange={setSort} />
                  <DensityToggle density={density} onChange={setDensity} />
                </div>
              </div>
              {density === "grid" ? (
                <div
                  className="grid gap-4"
                  style={{ gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))" }}
                >
                  {sorted.map((item) => (
                    <ItemCard
                      key={item.id}
                      item={item}
                      selected={item.id === selectedId}
                      onClick={() => onSelectItem(item.id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="-mx-6">
                  <ItemsTable items={sorted} selectedId={selectedId} onSelectItem={onSelectItem} />
                </div>
              )}
            </div>
          ) : (
            <ItemsChartsRow items={items} className="mx-auto max-w-4xl md:grid-cols-3" />
          )}
        </div>
      )}
    </main>
  );
}

// Mirrors the sticky-bar-then-tab-content shape of the loaded view so
// nothing jumps once real data swaps in.
function OverviewSkeleton() {
  return (
    <div className="p-6">
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <div className="rounded-xl border border-border p-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="mb-2 h-10 w-full last:mb-0" />
          ))}
        </div>
        <div className="rounded-xl border border-border p-4">
          <Skeleton className="mb-3 h-3 w-32" />
          <Skeleton className="h-[180px] w-full" />
        </div>
      </div>
    </div>
  );
}
