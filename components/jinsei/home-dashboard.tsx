"use client";

import { useMemo } from "react";
import {
  type Item,
  type ItemType,
  TODAY,
  fromISO,
  diffDays,
  upcoming,
} from "@/lib/jinsei";
import { HomeCommandCenter } from "./home-command-center";

export interface HomeStats {
  monthlySpend: number;
  itemCount: number;
  dueThisWeek: number;
  dueSoon: Item[];
  spendByType: { type: ItemType; label: string; value: number }[];
}

function monthlyEquivalent(item: Item): number {
  const price = item.history[0]?.price;
  if (price == null) return 0;
  return price * (30 / item.avgIntervalDays);
}

function useHomeStats(items: Item[]): HomeStats {
  return useMemo(() => {
    const monthlySpend = items.reduce((sum, i) => sum + monthlyEquivalent(i), 0);
    const dueThisWeek = items.filter((i) => {
      const n = diffDays(fromISO(i.predictedNext), TODAY);
      return n >= 0 && n <= 7;
    }).length;

    const byType = new Map<ItemType, number>();
    for (const item of items) {
      byType.set(item.type, (byType.get(item.type) ?? 0) + monthlyEquivalent(item));
    }
    const spendByType = Array.from(byType.entries())
      .map(([type, value]) => ({
        type,
        label: type.charAt(0).toUpperCase() + type.slice(1),
        value: Math.round(value),
      }))
      .filter((d) => d.value > 0)
      .sort((a, b) => b.value - a.value);

    return {
      monthlySpend,
      itemCount: items.length,
      dueThisWeek,
      dueSoon: upcoming(items, 8),
      spendByType,
    };
  }, [items]);
}

export function HomeDashboard({
  items,
  onSelectItem,
  onLog,
  onAdd,
  hasItems,
}: {
  items: Item[];
  onSelectItem: (id: string) => void;
  onLog: (id: string) => void;
  onAdd: () => void;
  hasItems: boolean;
}) {
  const stats = useHomeStats(items);

  return (
    <HomeCommandCenter
      items={items}
      stats={stats}
      onSelectItem={onSelectItem}
      onLog={onLog}
      onAdd={onAdd}
      hasItems={hasItems}
    />
  );
}
