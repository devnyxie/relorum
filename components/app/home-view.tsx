"use client";

import { useMemo } from "react";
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
  monthlyEquivalent,
  monthlySpendByType,
  upcoming,
} from "@/lib/domain";
import { useAuth } from "@/lib/auth-context";
import { pickGreeting } from "@/lib/greeting";
import { Skeleton } from "@/components/ui/skeleton";
import { ItemRow } from "./item-list";

interface HomeStats {
  monthlySpend: number;
  monthlyByType: MonthlySpend[];
  dueThisWeek: number;
  dueSoon: Item[];
}

function useHomeStats(items: Item[]): HomeStats {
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

// The financial pulse: one slim sticky bar with the number that matters
// most (monthly recurring spend, what's due this week), then what's due
// and upcoming below it. Pure inventory browsing lives on Items instead
// (see items-view.tsx).
export function HomeView({
  items,
  loading,
  selectedId,
  onSelectItem,
  onLog,
}: {
  items: Item[];
  loading: boolean;
  selectedId?: string | null;
  onSelectItem: (id: string) => void;
  onLog: (id: string) => void;
}) {
  const { user } = useAuth();
  const currency = user?.currency || "USD";
  const stats = useHomeStats(items);
  // Picked once per mount (not on every render, or the text would jump
  // around while the page stays open) - recomputes if the user object
  // arrives after the initial render (auth loads async).
  const greeting = useMemo(
    () => pickGreeting(new Date().getHours(), user?.first_name),
    [user?.first_name],
  );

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

      {loading ? (
        <HomeSkeleton />
      ) : (
        // overflow-y-auto and padding deliberately live on different
        // elements - see items-view.tsx's identical comment.
        <div className="min-h-0 flex-1 overflow-y-auto animate-fade-in">
          <div className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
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
        </div>
      )}
    </main>
  );
}

// Mirrors the sticky-bar-then-content shape of the loaded view so nothing
// jumps once real data swaps in.
function HomeSkeleton() {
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
