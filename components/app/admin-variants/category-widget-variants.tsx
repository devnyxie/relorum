"use client";

import { Pie, PieChart } from "recharts";
import { ChartContainer } from "@/components/ui/chart";
import { CategoryDot, SpendHeadline } from "@/components/app/category-waffle";
import { formatPrice } from "@/lib/domain";
import { formatShare } from "@/lib/chart-format";
import type { CategoryBreakdown, CategorySlice } from "@/lib/category-breakdown";

// Candidates for the "By category this month" card, next to the waffle
// Expenses ships. Delete the losers once one is picked.
export interface CategoryWidgetProps {
  breakdown: CategoryBreakdown;
  currency: string;
}

function ShareRow({ slice, currency, showAmount = true }: { slice: CategorySlice; currency: string; showAmount?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-footnote">
      <CategoryDot color={slice.color} />
      <span className="min-w-0 flex-1 truncate text-foreground">{slice.category}</span>
      {showAmount && <span className="tabular-nums text-muted-foreground">{formatPrice(slice.amount, currency)}</span>}
      <span className="w-9 text-right tabular-nums text-faint">{formatShare(slice.share)}</span>
    </div>
  );
}

// iPhone Storage: one segmented bar, a two-column key under it.
export function StorageBarWidget({ breakdown, currency }: CategoryWidgetProps) {
  return (
    <div className="flex flex-col gap-4">
      <SpendHeadline total={breakdown.total} currency={currency} />
      <div className="flex h-3.5 w-full gap-0.5 overflow-hidden rounded-full">
        {breakdown.slices.map((s) => (
          <div
            key={s.key}
            title={`${s.category} · ${formatPrice(s.amount, currency)}`}
            className="h-full first:rounded-l-full last:rounded-r-full"
            style={{ flexGrow: s.amount, flexBasis: 0, minWidth: 4, backgroundColor: s.color }}
          />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {breakdown.slices.map((s) => (
          <ShareRow key={s.key} slice={s} currency={currency} showAmount={false} />
        ))}
      </div>
    </div>
  );
}

// Not a chart: the total, the three biggest as tiles, the rest in a line.
export function TopTilesWidget({ breakdown, currency }: CategoryWidgetProps) {
  const top = breakdown.slices.filter((s) => s.key !== "rest").slice(0, 3);
  const rest = breakdown.slices.filter((s) => !top.includes(s));
  const restAmount = rest.reduce((sum, s) => sum + s.amount, 0);
  return (
    <div className="flex flex-col gap-4">
      <SpendHeadline total={breakdown.total} currency={currency} />
      <div className="grid grid-cols-3 gap-2">
        {top.map((s) => (
          <div key={s.key} className="flex min-w-0 flex-col gap-1 rounded-xl bg-foreground/6 p-3">
            <span className="h-1 w-6 rounded-full" style={{ backgroundColor: s.color }} />
            <span className="mt-1 truncate text-caption text-muted-foreground">{s.category}</span>
            <span className="truncate text-callout font-semibold tabular-nums text-foreground">
              {formatPrice(s.amount, currency)}
            </span>
            <span className="text-caption tabular-nums text-faint">{formatShare(s.share)}</span>
          </div>
        ))}
      </div>
      {rest.length > 0 && (
        <div className="flex items-center gap-2 text-footnote">
          <span className="flex gap-0.5">
            {rest.map((s) => (
              <CategoryDot key={s.key} color={s.color} className="size-2.5" />
            ))}
          </span>
          <span className="flex-1 text-muted-foreground">
            {rest.length} more {rest.length === 1 ? "category" : "categories"}
          </span>
          <span className="tabular-nums text-muted-foreground">{formatPrice(restAmount, currency)}</span>
        </div>
      )}
    </div>
  );
}

// Full donut beside its key: a whole circle gives thin slices room.
export function DonutSideWidget({ breakdown, currency }: CategoryWidgetProps) {
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative size-40 shrink-0">
        <ChartContainer config={{}} className="aspect-square size-full">
          <PieChart accessibilityLayer={false}>
            <Pie
              data={breakdown.slices.map((s) => ({ ...s, fill: s.color }))}
              dataKey="amount"
              nameKey="category"
              innerRadius="72%"
              outerRadius="100%"
              paddingAngle={2}
              startAngle={90}
              endAngle={-270}
              stroke="none"
              isAnimationActive={false}
            />
          </PieChart>
        </ChartContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-callout font-semibold tabular-nums text-foreground">
            {formatPrice(breakdown.total, currency)}
          </span>
          <span className="text-caption2 text-muted-foreground">this month</span>
        </div>
      </div>
      <div className="flex w-full min-w-0 flex-col gap-1.5">
        {breakdown.slices.map((s) => (
          <ShareRow key={s.key} slice={s} currency={currency} />
        ))}
      </div>
    </div>
  );
}
