"use client";

import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { ChartCard } from "@/components/app/items-insights";
import { useTooltipActivation, type TooltipActivation } from "@/components/app/chart-tooltip-activation";
import type { MonthlyTrendPoint } from "@/lib/bank-api";
import { compactAmount } from "@/lib/chart-format";
import { formatPrice } from "@/lib/domain";
import {
  CATEGORY_ORDER,
  categoryColor,
  categoryKey,
  UNCATEGORIZED_COLOR,
} from "@/lib/expense-categories";

const TREND_CHART_CONFIG: ChartConfig = {
  ...Object.fromEntries(
    CATEGORY_ORDER.map((category) => [
      categoryKey(category),
      { label: category, color: categoryColor(category) },
    ]),
  ),
  // "uncategorized" is labeled "Uncategorized" here, not "Other" - the
  // category literally named "Other" (see lib/expense-categories.ts) needs
  // its own distinct legend label, or the two would be indistinguishable
  // in the chart tooltip/legend.
  uncategorized: { label: "Uncategorized", color: UNCATEGORIZED_COLOR },
  other: { label: "Other", color: UNCATEGORIZED_COLOR },
};

function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1, 1).toLocaleDateString(undefined, {
    month: "short",
  });
}

// Lists only the categories with spend that month, largest first. A zero
// row says nothing the stacked bar doesn't already.
function TrendTooltip({
  active,
  payload,
  trendKeys,
  currency,
  activation,
}: {
  active?: boolean;
  payload?: { payload: Record<string, number | string> }[];
  trendKeys: string[];
  currency: string;
  activation: TooltipActivation;
}) {
  const shown = useTooltipActivation("trend", active, activation);
  if (!shown || !payload?.length) return null;
  const row = payload[0].payload;
  const entries = trendKeys
    .map((key) => ({
      key,
      label: TREND_CHART_CONFIG[key]?.label ?? key,
      color: TREND_CHART_CONFIG[key]?.color,
      amount: typeof row[key] === "number" ? row[key] : 0,
    }))
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  return (
    <div className="min-w-48 overflow-hidden rounded-lg border border-border/50 bg-background text-xs shadow-xl">
      <div className="border-b border-border/50 px-2.5 py-1.5 font-medium text-foreground">
        {row.month}
      </div>
      <div className="flex flex-col gap-1 px-2.5 py-1.5">
        {entries.map((entry) => (
          <div key={entry.key} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span
                className="size-2 shrink-0 rounded-xs"
                style={{ backgroundColor: entry.color }}
              />
              {entry.label}
            </span>
            <span className="font-mono font-medium tabular-nums text-foreground">
              {formatPrice(entry.amount, currency)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Spend per month, stacked by category.
export function CategoryTrendCard({
  trend,
  currency,
  activation,
  className,
}: {
  trend: MonthlyTrendPoint[];
  currency: string;
  activation: TooltipActivation;
  className?: string;
}) {
  const trendData = useMemo(
    () =>
      trend.map((point) => {
        const row: Record<string, number | string> = { month: monthLabel(point.month) };
        for (const c of point.by_category) {
          row[categoryKey(c.category)] = parseFloat(c.amount);
        }
        return row;
      }),
    [trend],
  );

  const trendKeys = useMemo(() => {
    const present = new Set(trend.flatMap((p) => p.by_category.map((c) => categoryKey(c.category))));
    return [...CATEGORY_ORDER.map(categoryKey), "other", "uncategorized"].filter((key) => present.has(key));
  }, [trend]);

  return (
    <ChartCard
      className={className}
      title={`Last ${trendData.length} month${trendData.length === 1 ? "" : "s"}`}
    >
      <ChartContainer config={TREND_CHART_CONFIG} className="w-full">
        <BarChart
          data={trendData}
          margin={{ left: 0, right: 0, top: 4, bottom: 0 }}
          accessibilityLayer={false}
        >
          <CartesianGrid vertical={false} className="stroke-border/40" />
          <ChartTooltip
            content={<TrendTooltip trendKeys={trendKeys} currency={currency} activation={activation} />}
          />
          <XAxis
            dataKey="month"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11 }}
          />
          {/* domain forces the scale to start at 0 - Recharts'
              default 'auto' domain doesn't guarantee a zero floor
              for a bar chart, so without this the bars floated
              mid-height instead of sitting on a baseline. A light
              reference axis (Tremor's charts always show one)
              replaces the fully-hidden one so the bar heights
              mean something at a glance instead of only on hover. */}
          <YAxis
            width={36}
            domain={[0, "auto"]}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11 }}
            tickFormatter={compactAmount}
          />
          {trendKeys.map((key, i) => (
            <Bar
              key={key}
              dataKey={key}
              stackId="expenses"
              fill={`var(--color-${key})`}
              stroke="var(--background)"
              strokeWidth={2}
              isAnimationActive={false}
              radius={i === trendKeys.length - 1 ? [2, 2, 0, 0] : 0}
            />
          ))}
        </BarChart>
      </ChartContainer>
    </ChartCard>
  );
}
