"use client";

import { useMemo } from "react";
import {
  type Item,
  type MonthlySpend,
  dueWithinDays,
  monthlyEquivalent,
  monthlySpendByType,
  upcoming,
} from "@/lib/jinsei";
import { HomeCommandCenter } from "./home-command-center";

export interface HomeStats {
  monthlySpend: number;
  dueThisWeek: number;
  dueSoon: Item[];
  monthlyByType: MonthlySpend[];
  trendDelta: number;
}

function useHomeStats(items: Item[]): HomeStats {
  return useMemo(() => {
    const monthlySpend = items.reduce((sum, i) => sum + monthlyEquivalent(i), 0);
    const monthlyByType = monthlySpendByType(items, 6);
    const last = monthlyByType[monthlyByType.length - 1];
    const prev = monthlyByType[monthlyByType.length - 2];
    const trendDelta = last && prev ? last.total - prev.total : 0;

    return {
      monthlySpend,
      dueThisWeek: dueWithinDays(items, 7),
      dueSoon: upcoming(items, 8),
      monthlyByType,
      trendDelta,
    };
  }, [items]);
}

export function HomeDashboard({
  items,
  selectedId,
  onSelectItem,
  onLog,
  onAdd,
  hasItems,
  filtered,
}: {
  items: Item[];
  selectedId?: string | null;
  onSelectItem: (id: string) => void;
  onLog: (id: string) => void;
  onAdd: () => void;
  hasItems: boolean;
  filtered: boolean;
}) {
  const stats = useHomeStats(items);

  return (
    <HomeCommandCenter
      items={items}
      stats={stats}
      selectedId={selectedId}
      onSelectItem={onSelectItem}
      onLog={onLog}
      onAdd={onAdd}
      hasItems={hasItems}
      filtered={filtered}
    />
  );
}
