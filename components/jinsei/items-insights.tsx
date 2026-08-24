"use client";

import { useMemo } from "react";
import { Cell, Label, Pie, PieChart } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  type Item,
  type ItemType,
  TODAY,
  TYPE_META,
  diffDays,
  formatPrice,
  fromISO,
  monthlyEquivalent,
} from "@/lib/jinsei";

interface TypeBreakdown {
  type: ItemType;
  count: number;
  spend: number;
  fill: string;
}

export function ItemsInsights({ items }: { items: Item[] }) {
  const { data, config, totalCount, totalSpend, dueThisWeek } = useMemo(() => {
    const byType = new Map<ItemType, { count: number; spend: number }>();
    for (const item of items) {
      const entry = byType.get(item.type) ?? { count: 0, spend: 0 };
      entry.count += 1;
      entry.spend += monthlyEquivalent(item);
      byType.set(item.type, entry);
    }

    const data: TypeBreakdown[] = Array.from(byType.entries())
      .map(([type, { count, spend }]) => ({
        type,
        count,
        spend,
        fill: `var(--color-${type})`,
      }))
      .sort((a, b) => b.count - a.count);

    const config: ChartConfig = Object.fromEntries(
      Object.entries(TYPE_META).map(([type, meta]) => [
        type,
        { label: meta.label, color: meta.colorVar },
      ]),
    );

    const dueThisWeek = items.filter((item) => {
      const n = diffDays(fromISO(item.predictedNext), TODAY);
      return n >= 0 && n <= 7;
    }).length;

    return {
      data,
      config,
      totalCount: items.length,
      totalSpend: data.reduce((sum, d) => sum + d.spend, 0),
      dueThisWeek,
    };
  }, [items]);

  if (items.length === 0) return null;

  return (
    <div className="border-b border-border px-6 py-5">
      <div className="grid grid-cols-3 gap-3">
        <StatTile label="Items tracked" value={String(totalCount)} />
        <StatTile label="Monthly recurring" value={formatPrice(totalSpend)} />
        <StatTile label="Due this week" value={String(dueThisWeek)} />
      </div>

      <div className="mt-4 flex items-center gap-6">
        <ChartContainer
          config={config}
          className="aspect-square h-[140px] w-[140px] shrink-0"
        >
          <PieChart>
            <ChartTooltip content={<ChartTooltipContent hideLabel />} />
            <Pie
              data={data}
              dataKey="count"
              nameKey="type"
              innerRadius={42}
              outerRadius={64}
              strokeWidth={3}
              isAnimationActive={false}
            >
              {data.map((entry) => (
                <Cell key={entry.type} fill={entry.fill} />
              ))}
              <Label
                content={({ viewBox }) => {
                  if (!viewBox || !("cx" in viewBox)) return null;
                  return (
                    <text
                      x={viewBox.cx}
                      y={viewBox.cy}
                      textAnchor="middle"
                      dominantBaseline="middle"
                    >
                      <tspan
                        x={viewBox.cx}
                        y={viewBox.cy}
                        className="fill-foreground text-xl font-semibold"
                      >
                        {totalCount}
                      </tspan>
                      <tspan
                        x={viewBox.cx}
                        y={(viewBox.cy ?? 0) + 18}
                        className="fill-muted-foreground text-[10px]"
                      >
                        items
                      </tspan>
                    </text>
                  );
                }}
              />
            </Pie>
          </PieChart>
        </ChartContainer>

        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          {data.map((entry) => (
            <div key={entry.type} className="flex items-center gap-3 text-[13px]">
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: TYPE_META[entry.type].colorVar }}
              />
              <span className="w-24 shrink-0 truncate capitalize text-foreground">
                {entry.type}
              </span>
              <span className="w-6 shrink-0 tabular-nums text-muted-foreground">
                {entry.count}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {formatPrice(entry.spend)}/mo
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border p-3">
      <span className="text-[10px] uppercase tracking-wide text-faint">{label}</span>
      <span className="text-[18px] font-medium tabular-nums text-foreground">{value}</span>
    </div>
  );
}
