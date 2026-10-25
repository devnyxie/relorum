"use client";

import { useMemo, useState } from "react";
import { ChartCard } from "@/components/app/items-insights";
import { GLASS } from "@/components/app/glass";
import { VariantGroup } from "@/components/app/admin-variants/variant-group";
import { CategoryWaffle } from "@/components/app/category-waffle";
import {
  DonutSideWidget,
  StorageBarWidget,
  TopTilesWidget,
  type CategoryWidgetProps,
} from "@/components/app/admin-variants/category-widget-variants";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useExpensesView } from "@/lib/use-expenses-view";
import { breakdownByCategory } from "@/lib/category-breakdown";

const VARIANTS: { title: string; description: string; Widget: React.ComponentType<CategoryWidgetProps> }[] = [
  {
    title: "Waffle (on Expenses)",
    description: "One square per percent. Hover or tap a category's squares or key and the headline becomes its amount.",
    Widget: CategoryWaffle,
  },
  { title: "Storage bar", description: "iPhone Storage: one segmented bar, two-column key.", Widget: StorageBarWidget },
  { title: "Top three tiles", description: "Not a chart: total, the three biggest as tiles, the rest in one line.", Widget: TopTilesWidget },
  { title: "Donut + side key", description: "Full circle beside its key - thin slices get twice the room of a half arc.", Widget: DonutSideWidget },
];

type Source = "this" | "last";

export function AdminCategoryWidgetPreview() {
  const { view: summary } = useExpensesView(null);
  const [source, setSource] = useState<Source>("this");

  // "Last month" stands in early in a month, when this one has little data.
  const breakdown = useMemo(() => {
    const trend = summary?.monthly_trend ?? [];
    const rows = source === "this" ? (summary?.by_category ?? []) : (trend[trend.length - 2]?.by_category ?? []);
    return breakdownByCategory(rows);
  }, [source, summary]);

  if (!summary) {
    return <p className="p-6 text-callout text-muted-foreground">Loading your expenses summary…</p>;
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-6 pb-24">
      <div className="sm:w-72">
        <SegmentedControl
          ariaLabel="Data"
          value={source}
          onChange={setSource}
          options={[
            { value: "this", label: "This month" },
            { value: "last", label: "Last month" },
          ]}
        />
      </div>
      {VARIANTS.map(({ title, description, Widget }) => (
        <VariantGroup key={title} title={title} description={description}>
          <ChartCard title="By category this month" className={GLASS}>
            {breakdown.slices.length === 0 ? (
              <p className="py-6 text-center text-footnote text-muted-foreground">Nothing categorized yet.</p>
            ) : (
              <Widget breakdown={breakdown} currency={summary.currency} />
            )}
          </ChartCard>
        </VariantGroup>
      ))}
    </div>
  );
}
