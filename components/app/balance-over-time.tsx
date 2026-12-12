"use client";

import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { ChartCard } from "@/components/app/items-insights";
import { Select, type SelectOption } from "@/components/ui/select";
import { useTooltipActivation, type TooltipActivation } from "@/components/app/chart-tooltip-activation";
import { compactAmount } from "@/lib/chart-format";
import { formatPrice } from "@/lib/domain";

// Literal hex, not var(--color-chart-balance) - keep in sync with
// app/globals.css's --chart-balance. Apple's systemGreen (dark).
const CHART_BALANCE_COLOR = "#30d158";

// Window picker for the chart - a Select, not a Brush drag-to-zoom control,
// which doesn't suit touch. "all" has no day count since it means "don't
// filter".
type BalanceWindow = "7d" | "30d" | "90d" | "180d" | "365d" | "all";

const BALANCE_WINDOW_OPTIONS: SelectOption<BalanceWindow>[] = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 3 months" },
  { value: "180d", label: "Last 6 months" },
  { value: "365d", label: "Last year" },
  { value: "all", label: "All time" },
];

const BALANCE_WINDOW_DAYS: Record<Exclude<BalanceWindow, "all">, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "180d": 180,
  "365d": 365,
};

export function dayLabel(date: string): string {
  const [year, m, d] = date.split("-").map(Number);
  return new Date(year, m - 1, d).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function BalanceTooltip({
  active,
  payload,
  currency,
  activation,
}: {
  active?: boolean;
  payload?: { payload: { date: string; balance: number } }[];
  currency: string;
  activation: TooltipActivation;
}) {
  const shown = useTooltipActivation("balance", active, activation);
  if (!shown || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="min-w-36 overflow-hidden rounded-lg border border-border/50 bg-background text-xs shadow-xl">
      <div className="border-b border-border/50 px-2.5 py-1.5 font-medium text-foreground">{dayLabel(point.date)}</div>
      <div className="flex items-center justify-between gap-3 px-2.5 py-1.5">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <span className="size-2 shrink-0 rounded-xs" style={{ backgroundColor: CHART_BALANCE_COLOR }} />
          Balance
        </span>
        <span className="font-mono font-medium tabular-nums text-foreground">{formatPrice(point.balance, currency)}</span>
      </div>
    </div>
  );
}

// Balance over time, oldest point first. A picker (not a drag-to-zoom
// Brush) sets how much history shows - full history in one static line is
// unreadable once it spans months, and a Brush's drag handles are a poor
// fit for touch. Defaults to 30 days, short enough for a phone-width card.
// step: the balance holds until the next point (stated balances) rather
// than moving between them.
export function BalanceOverTimeCard({
  points,
  currency,
  activation,
  step = false,
  defaultWindow = "30d",
  className,
}: {
  points: { date: string; balance: number }[];
  currency: string;
  activation: TooltipActivation;
  step?: boolean;
  defaultWindow?: BalanceWindow;
  className?: string;
}) {
  const [window, setWindow] = useState<BalanceWindow>(defaultWindow);
  const shown = useMemo(() => {
    if (window === "all" || points.length === 0) return points;
    const cutoff = new Date(points[points.length - 1].date);
    cutoff.setDate(cutoff.getDate() - BALANCE_WINDOW_DAYS[window]);
    const found = points.findIndex((p) => new Date(p.date) >= cutoff);
    return found === -1 ? points : points.slice(found);
  }, [points, window]);

  return (
    <ChartCard
      title="Balance over time"
      className={className}
      action={<Select appearance="pill" ariaLabel="Time range" value={window} options={BALANCE_WINDOW_OPTIONS} onChange={setWindow} />}
    >
      <ChartContainer config={{ balance: { label: "Balance", color: CHART_BALANCE_COLOR } }} className="h-64 w-full">
        <AreaChart data={shown} margin={{ left: 4, right: 12, top: 16, bottom: 0 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} className="stroke-border/40" />
          <ChartTooltip
            cursor={{ stroke: "var(--border)", strokeDasharray: "3 3" }}
            content={<BalanceTooltip currency={currency} activation={activation} />}
          />
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11 }}
            tickMargin={8}
            minTickGap={48}
            tickFormatter={dayLabel}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11 }}
            tickMargin={8}
            width={48}
            domain={["dataMin - 200", "dataMax + 200"]}
            tickFormatter={compactAmount}
          />
          {/* Flat fillOpacity, not a top-to-bottom gradient - a gradient's
              stops scale to the whole path's bounding box, and salary
              spikes make that box much taller than the day-to-day
              stretches, so its fade reads as invisible everywhere else. */}
          <Area
            dataKey="balance"
            type={step ? "stepAfter" : "monotone"}
            stroke={CHART_BALANCE_COLOR}
            strokeWidth={2}
            fill={CHART_BALANCE_COLOR}
            fillOpacity={0.15}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--background)" }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ChartContainer>
    </ChartCard>
  );
}
