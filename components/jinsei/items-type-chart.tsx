"use client";

import { useMemo } from "react";
import { Cell, Label, Pie, PieChart } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { type Item, TYPE_META } from "@/lib/jinsei";

export function ItemsTypeChart({ items }: { items: Item[] }) {
  const { data, config, total } = useMemo(() => {
    const counts = new Map<string, number>();
    items.forEach((item) => {
      counts.set(item.type, (counts.get(item.type) ?? 0) + 1);
    });

    const data = Array.from(counts.entries()).map(([type, count]) => ({
      type,
      count,
      fill: `var(--color-${type})`,
    }));

    const config: ChartConfig = Object.fromEntries(
      Object.entries(TYPE_META).map(([type, meta]) => [
        type,
        { label: meta.label, color: meta.colorVar },
      ]),
    );

    return { data, config, total: items.length };
  }, [items]);

  if (items.length === 0) {
    return null;
  }

  return (
    <div className="flex items-center gap-6 border-b border-border px-6 py-5">
      <ChartContainer
        config={config}
        className="aspect-square h-[160px] w-[160px] shrink-0"
      >
        <PieChart>
          <ChartTooltip content={<ChartTooltipContent hideLabel />} />
          <Pie
            data={data}
            dataKey="count"
            nameKey="type"
            innerRadius={48}
            outerRadius={72}
            strokeWidth={3}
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
                      className="fill-foreground text-2xl font-semibold"
                    >
                      {total}
                    </tspan>
                    <tspan
                      x={viewBox.cx}
                      y={(viewBox.cy ?? 0) + 20}
                      className="fill-muted-foreground text-xs"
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

      <div className="flex flex-col gap-2">
        {data.map((entry) => (
          <div key={entry.type} className="flex items-center gap-2 text-[13px]">
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: TYPE_META[entry.type as Item["type"]].colorVar }}
            />
            <span className="capitalize text-foreground">{entry.type}</span>
            <span className="text-muted-foreground">{entry.count}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
