"use client";

import { useMemo } from "react";
import { Bar, BarChart, Cell, Label, Pie, PieChart, RadialBar, RadialBarChart, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { InfoTooltip } from "@/components/ui/tooltip";
import {
  CATEGORIES,
  type CadenceLabel,
  type Item,
  type ItemType,
  TYPE_META,
  cadenceBuckets,
  categoryCounts,
} from "@/lib/domain";

// A tonal (not hue-coded, per TYPE_META) ramp for cadence - all three stops
// stay well above the dark theme's background luminance so none of them
// wash out. Mixing the darkest stop toward black (an earlier attempt) made
// it nearly invisible against the page; this ramp only varies saturation.
const CADENCE_COLORS: Record<CadenceLabel, string> = {
  Weekly: "#93c5fd",
  Monthly: "var(--accent)",
  Seasonal: "#1d4ed8",
};

const TYPE_COUNT = Object.keys(TYPE_META).length;

export function ItemsInsights({ items }: { items: Item[] }) {
  const {
    totalCount,
    categoriesInUse,
    typesTracked,
    typeData,
    typeConfig,
    cadenceData,
    cadenceConfig,
    categoryData,
    categoryConfig,
  } = useMemo(() => {
    const byType = new Map<ItemType, number>();
    for (const item of items) byType.set(item.type, (byType.get(item.type) ?? 0) + 1);

    const typeData = Array.from(byType.entries())
      .map(([type, count]) => ({ type, count, fill: `var(--color-${type})` }))
      .sort((a, b) => b.count - a.count);

    const typeConfig: ChartConfig = Object.fromEntries(
      Object.entries(TYPE_META).map(([type, meta]) => [type, { label: meta.label, color: meta.colorVar }]),
    );

    const cadenceData = cadenceBuckets(items)
      .filter((b) => b.count > 0)
      .map((b) => ({ ...b, fill: `var(--color-${b.bucket})` }));

    const cadenceConfig: ChartConfig = Object.fromEntries(
      (Object.keys(CADENCE_COLORS) as CadenceLabel[]).map((bucket) => [
        bucket,
        { label: bucket, color: CADENCE_COLORS[bucket] },
      ]),
    );

    const counts = categoryCounts(items);
    const categoryData = Object.entries(counts)
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);

    const categoryConfig: ChartConfig = {
      count: { label: "Items", color: "var(--accent)" },
    };

    return {
      totalCount: items.length,
      categoriesInUse: new Set(items.map((i) => i.category)).size,
      typesTracked: new Set(items.map((i) => i.type)).size,
      typeData,
      typeConfig,
      cadenceData,
      cadenceConfig,
      categoryData,
      categoryConfig,
    };
  }, [items]);

  if (items.length === 0) return null;

  return (
    <div className="border-b border-border px-6 py-5">
      <div className="grid grid-cols-3 gap-3">
        <StatTile label="Items tracked" value={String(totalCount)} />
        <StatTile label="Categories in use" value={`${categoriesInUse} of ${CATEGORIES.length}`} />
        <StatTile label="Types tracked" value={`${typesTracked} of ${TYPE_COUNT}`} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-3">
        <ChartCard title="By type">
          <div className="flex items-center gap-5">
            <ChartContainer config={typeConfig} className="aspect-square h-[120px] w-[120px] shrink-0">
              <PieChart>
                <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                <Pie
                  data={typeData}
                  dataKey="count"
                  nameKey="type"
                  innerRadius={36}
                  outerRadius={54}
                  strokeWidth={3}
                  isAnimationActive={false}
                >
                  {typeData.map((entry) => (
                    <Cell key={entry.type} fill={entry.fill} />
                  ))}
                  <Label
                    content={({ viewBox }) => {
                      if (!viewBox || !("cx" in viewBox)) return null;
                      return (
                        <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                          <tspan x={viewBox.cx} y={viewBox.cy} className="fill-foreground text-lg font-semibold">
                            {totalCount}
                          </tspan>
                        </text>
                      );
                    }}
                  />
                </Pie>
              </PieChart>
            </ChartContainer>

            <div className="flex min-w-0 flex-1 flex-col gap-2">
              {typeData.map((entry) => (
                <div key={entry.type} className="flex items-center gap-2 text-[12px]">
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: TYPE_META[entry.type].colorVar }}
                  />
                  <span className="min-w-0 flex-1 truncate capitalize text-foreground">{entry.type}</span>
                  <span className="tabular-nums text-muted-foreground">{entry.count}</span>
                </div>
              ))}
            </div>
          </div>
        </ChartCard>

        <ChartCard title="By cadence">
          <div className="flex items-center gap-5">
            <ChartContainer config={cadenceConfig} className="aspect-square h-[120px] w-[120px] shrink-0">
              <RadialBarChart
                data={cadenceData}
                innerRadius={20}
                outerRadius={58}
                startAngle={90}
                endAngle={-270}
              >
                <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                <RadialBar
                  dataKey="count"
                  background={{ fill: "var(--border-strong)" }}
                  cornerRadius={4}
                  isAnimationActive={false}
                >
                  {cadenceData.map((entry) => (
                    <Cell key={entry.bucket} fill={entry.fill} />
                  ))}
                </RadialBar>
              </RadialBarChart>
            </ChartContainer>

            <div className="flex min-w-0 flex-1 flex-col gap-2">
              {cadenceData.map((entry) => (
                <div key={entry.bucket} className="flex items-center gap-2 text-[12px]">
                  <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: CADENCE_COLORS[entry.bucket] }} />
                  <span className="min-w-0 flex-1 truncate text-foreground">{entry.bucket}</span>
                  <span className="tabular-nums text-muted-foreground">{entry.count}</span>
                </div>
              ))}
            </div>
          </div>
        </ChartCard>

        <ChartCard title="By category">
          <ChartContainer config={categoryConfig} className="h-[130px] w-full">
            <BarChart data={categoryData} layout="vertical" margin={{ left: 0, right: 8, top: 0, bottom: 0 }}>
              <ChartTooltip content={<ChartTooltipContent hideLabel />} />
              <XAxis type="number" hide />
              <YAxis
                type="category"
                dataKey="category"
                width={84}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11 }}
              />
              <Bar dataKey="count" fill="var(--color-count)" radius={3} barSize={11} isAnimationActive={false} />
            </BarChart>
          </ChartContainer>
        </ChartCard>
      </div>
    </div>
  );
}

export function ChartCard({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-xl border border-border p-4 ${className ?? ""}`}>
      <h3 className="mb-3 text-[10px] font-medium uppercase tracking-widest text-faint">{title}</h3>
      {children}
    </div>
  );
}

export function StatTile({
  label,
  value,
  hint,
  delta,
}: {
  label: string;
  value: string;
  hint?: React.ReactNode;
  delta?: { value: string; positive: boolean };
}) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border p-3">
      <span className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-faint">
        {label}
        {hint && <InfoTooltip content={hint} />}
      </span>
      <span className="text-[18px] font-medium tabular-nums text-foreground">{value}</span>
      {delta && (
        <span
          className={`text-[11px] tabular-nums ${
            delta.positive ? "text-type-consumable" : "text-destructive"
          }`}
        >
          {delta.value}
        </span>
      )}
    </div>
  );
}
