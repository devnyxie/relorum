"use client";

import { useMemo } from "react";
import { Repeat } from "lucide-react";
import { CURRENT_USER_NAME, type Item, type ItemType, formatPrice, relativeLabel } from "@/lib/jinsei";
import { cn } from "@/lib/utils";
import { ItemIcon } from "./item-icon";
import { AnimatedChart } from "../abui/animatedChart";
import type { HomeStats } from "./home-dashboard";

// Written as literal strings (not interpolated) so Tailwind's scanner picks them up.
const TYPE_BAR_CLASS: Record<ItemType, string> = {
  consumable: "bg-type-consumable/25",
  subscription: "bg-type-subscription/25",
  durable: "bg-type-durable/25",
  obligation: "bg-type-obligation/25",
};
const TYPE_BORDER_CLASS: Record<ItemType, string> = {
  consumable: "border-type-consumable",
  subscription: "border-type-subscription",
  durable: "border-type-durable",
  obligation: "border-type-obligation",
};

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
  onSelectItem,
  onLog,
  onAdd,
  hasItems,
}: {
  items: Item[];
  stats: HomeStats;
  onSelectItem: (id: string) => void;
  onLog: (id: string) => void;
  onAdd: () => void;
  hasItems: boolean;
}) {
  const chartColumns = useMemo(
    () =>
      stats.spendByType.map((d) => ({
        title: d.label,
        value: d.value,
        prependString: "$",
        className: TYPE_BAR_CLASS[d.type],
        topBorderClassName: TYPE_BORDER_CLASS[d.type],
      })),
    [stats.spendByType],
  );
  const chartMax = Math.max(1, ...stats.spendByType.map((d) => d.value));

  return (
    <main className="relative flex min-w-0 flex-1 flex-col overflow-auto bg-background">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
        <h1 className="text-[18px] font-medium tracking-tight text-foreground">
          {greeting()}, {CURRENT_USER_NAME}
        </h1>
      </div>

      {!hasItems ? (
        <EmptyState onAdd={onAdd} />
      ) : (
        <div className="flex flex-1 flex-col gap-6 p-6">
          {/* Stat tiles */}
          <div className="grid grid-cols-3 gap-3">
            <StatTile label="Monthly recurring" value={formatPrice(stats.monthlySpend)} />
            <StatTile label="Items tracked" value={String(stats.itemCount)} />
            <StatTile label="Due this week" value={String(stats.dueThisWeek)} />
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
                  return (
                    <li
                      key={item.id}
                      className={cn(
                        "flex items-center gap-3 px-4 py-2.5",
                        i !== stats.dueSoon.length - 1 && "border-b border-border",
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
                        className="shrink-0 rounded-md border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
                      >
                        Log
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>

          {/* Spend by type */}
          {chartColumns.length > 0 && (
            <div className="rounded-xl border border-border">
              <h2 className="border-b border-border px-4 py-3 text-[11px] font-medium uppercase tracking-widest text-faint">
                Spend by type (monthly equivalent)
              </h2>
              <div className="h-40 w-full">
                <AnimatedChart
                  className="h-full w-full border-0"
                  valueClassName="text-sm text-muted-foreground"
                  columns={chartColumns}
                  maxValue={chartMax}
                  restartOnDataChange
                />
              </div>
            </div>
          )}
        </div>
      )}
    </main>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-border p-4">
      <span className="text-[11px] uppercase tracking-wide text-faint">{label}</span>
      <span className="text-[22px] font-medium tabular-nums text-foreground">{value}</span>
    </div>
  );
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6">
      <span className="flex h-12 w-12 items-center justify-center rounded-full border border-border">
        <Repeat className="h-5 w-5 text-faint" />
      </span>
      <p className="text-[14px] text-muted-foreground">Add your first item</p>
      <button
        type="button"
        onClick={onAdd}
        className="rounded-md bg-accent px-4 py-2 text-[13px] font-medium text-accent-foreground transition-opacity hover:opacity-90"
      >
        Add item
      </button>
    </div>
  );
}
