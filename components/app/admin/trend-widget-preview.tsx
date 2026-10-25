"use client";

import { useMemo, useState } from "react";
import { ChartCard } from "@/components/app/items-insights";
import { GLASS } from "@/components/app/glass";
import { VariantGroup } from "@/components/app/admin-variants/variant-group";
import { CategoryTrendCard } from "@/components/app/category-trend-card";
import type { ChartId } from "@/components/app/chart-tooltip-activation";
import {
  CategoryMonthBarsWidget,
  HeatmapWidget,
  MixBarsWidget,
  MonthTotalsWidget,
  MoversWidget,
  ProjectionWidget,
  SlopeWidget,
  SmallMultiplesWidget,
  SparklineTableWidget,
  type TrendWidgetProps,
} from "@/components/app/admin-variants/trend-widget-variants";
import { useExpensesView } from "@/lib/use-expenses-view";
import { categoryTrend } from "@/lib/category-trend";

const VARIANTS: { title: string; description: string; Widget: React.ComponentType<TrendWidgetProps> }[] = [
  { title: "1 · Month totals", description: "Three numbers, each with its change and a thin mix bar. The running month shows its pace.", Widget: MonthTotalsWidget },
  { title: "2 · Mix bars", description: "One 100% bar per month: how the mix shifted, with totals beside.", Widget: MixBarsWidget },
  { title: "3 · Category month bars", description: "Each category with its months as fading bars on one shared scale.", Widget: CategoryMonthBarsWidget },
  { title: "4 · Sparkline table", description: "Stocks-app rows: name, sparkline, latest amount, change vs last month (pace-adjusted).", Widget: SparklineTableWidget },
  { title: "5 · Slope chart", description: "One line per category across the months, named at the end.", Widget: SlopeWidget },
  { title: "6 · Heatmap", description: "Categories by months; the stronger the colour, the more spent.", Widget: HeatmapWidget },
  { title: "7 · Projection", description: "Month totals as bars; the running month shows where it's headed against your usual month.", Widget: ProjectionWidget },
  { title: "8 · Biggest movers", description: "Not a chart: the four categories furthest from your usual, up or down.", Widget: MoversWidget },
  { title: "9 · Small multiples", description: "A tile per category with its own three bars; dashed outline is this month's pace.", Widget: SmallMultiplesWidget },
];

// Each candidate at the width it gets on Expenses (half of the desktop row).
export function AdminTrendWidgetPreview() {
  const { view: summary } = useExpensesView(null);
  const [activeChartId, setActiveChartId] = useState<ChartId | null>(null);
  const trend = useMemo(() => categoryTrend(summary?.monthly_trend ?? []), [summary]);

  if (!summary) {
    return <p className="p-6 text-callout text-muted-foreground">Loading your expenses summary…</p>;
  }

  const empty = trend.months.every((m) => m.total === 0);
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 p-6 pb-24">
      <VariantGroup title="Current · Stacked columns" description="What Expenses shows now, for reference.">
        <CategoryTrendCard
          trend={summary.monthly_trend}
          currency={summary.currency}
          activation={{ activeChartId, onActivate: setActiveChartId }}
          className={GLASS}
        />
      </VariantGroup>
      {VARIANTS.map(({ title, description, Widget }) => (
        <VariantGroup key={title} title={title} description={description}>
          <ChartCard title={`Last ${trend.months.length} months`} className={GLASS}>
            {empty ? (
              <p className="py-6 text-center text-footnote text-muted-foreground">Nothing categorized yet.</p>
            ) : (
              <Widget trend={trend} currency={summary.currency} />
            )}
          </ChartCard>
        </VariantGroup>
      ))}
    </div>
  );
}
