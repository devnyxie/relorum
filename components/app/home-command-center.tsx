"use client";

import { Repeat } from "lucide-react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  type Item,
  formatPrice,
  relativeLabel,
  shortDate,
  subscriptionRenewalLocked,
} from "@/lib/domain";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { InfoTooltip } from "@/components/ui/tooltip";
import { ItemIcon } from "./item-icon";
import type { HomeStats } from "./home-dashboard";

const spendChartConfig: ChartConfig = {
  total: { label: "Total spend", color: "var(--accent)" },
};

function formatDelta(delta: number, currency: string): string {
  const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
  return `${sign}${formatPrice(Math.abs(delta), currency)}`;
}

// Subtle, not a fully saturated red/green - blended toward the tile's
// normal foreground rather than a raw semantic color.
function deltaColor(delta: number): string | undefined {
  if (delta > 0) return "color-mix(in oklab, var(--destructive) 65%, var(--foreground))";
  if (delta < 0) return "color-mix(in oklab, #22c55e 65%, var(--foreground))";
  return undefined;
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Good night";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export function HomeCommandCenter({
  items,
  stats,
  selectedId,
  onSelectItem,
  onLog,
  onAdd,
  hasItems,
  filtered,
}: {
  items: Item[];
  stats: HomeStats;
  selectedId?: string | null;
  onSelectItem: (id: string) => void;
  onLog: (id: string) => void;
  onAdd: () => void;
  hasItems: boolean;
  filtered: boolean;
}) {
  const { user } = useAuth();
  const currency = user?.currency || "USD";

  return (
    <main className="relative flex min-w-0 flex-1 flex-col overflow-auto bg-background">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
        <h1 className="text-[18px] font-medium tracking-tight text-foreground">
          {greeting()}
          {user ? `, ${user.name}` : ""}
        </h1>
      </div>

      {!hasItems ? (
        <EmptyState onAdd={onAdd} filtered={filtered} />
      ) : (
        <div className="flex flex-1 flex-col gap-6 p-6">
          {/* Stat tiles */}
          <div className="grid grid-cols-3 gap-3">
            <StatTile
              label="Monthly recurring"
              value={formatPrice(stats.monthlySpend, currency)}
              info="Each item's real price normalized to a 30-day month - an item billed every 32 days shows a slightly lower figure here than its actual charge, and one billed every 28 shows slightly higher."
            />
            <StatTile label="Due this week" value={String(stats.dueThisWeek)} />
            <StatTile
              label="Vs. last month"
              value={formatDelta(stats.trendDelta, currency)}
              valueColor={deltaColor(stats.trendDelta)}
            />
          </div>

          {/* Due soon */}
          <div className="rounded-xl border border-border">
            <h2 className="border-b border-border px-4 py-3 text-[11px] font-medium uppercase tracking-widest text-faint">
              Due soon
            </h2>
            <ul>
              {stats.dueSoon.length === 0 ? (
                <li className="px-4 py-6 text-center text-[13px] text-faint">
                  Nothing due soon
                </li>
              ) : (
                stats.dueSoon.map((item, i) => {
                  const rel = relativeLabel(item.predictedNext);
                  const isSoon = rel === "today" || rel === "tomorrow";
                  const active = item.id === selectedId;
                  return (
                    <li
                      key={item.id}
                      className={cn(
                        "flex items-center gap-3 px-4 py-2.5",
                        i !== stats.dueSoon.length - 1 && "border-b border-border",
                        active && "bg-card ring-1 ring-inset ring-accent/50",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectItem(item.id)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <ItemIcon item={item} size="md" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] text-foreground">
                            {item.name}
                          </span>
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
                        onClick={() => onLog(item.id)}
                        disabled={subscriptionRenewalLocked(item)}
                        title={
                          subscriptionRenewalLocked(item)
                            ? `Next renewal available ${shortDate(item.predictedNext)}`
                            : undefined
                        }
                        className="shrink-0 rounded-md border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Log
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>

          {/* Monthly spend trend */}
          <div className="rounded-xl border border-border">
            <h2 className="border-b border-border px-4 py-3 text-[11px] font-medium uppercase tracking-widest text-faint">
              Monthly spend trend
            </h2>
            <div className="p-4">
              <MonthlySpendChart data={stats.monthlyByType} />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function MonthlySpendChart({ data }: { data: HomeStats["monthlyByType"] }) {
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

function StatTile({
  label,
  value,
  valueColor,
  info,
}: {
  label: string;
  value: string;
  valueColor?: string;
  info?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-border p-4">
      <span className="flex items-center gap-1 text-[11px] uppercase tracking-wide text-faint">
        {label}
        {info && <InfoTooltip content={info} />}
      </span>
      <span
        className="text-[22px] font-medium tabular-nums text-foreground"
        style={valueColor ? { color: valueColor } : undefined}
      >
        {value}
      </span>
    </div>
  );
}

function EmptyState({ onAdd, filtered }: { onAdd: () => void; filtered: boolean }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6">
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
