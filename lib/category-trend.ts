import type { MonthlyTrendPoint } from "@/lib/bank-api";
import { breakdownByCategory } from "@/lib/category-breakdown";
import { categoryKey } from "@/lib/expense-categories";

export interface TrendMonth {
  month: string; // "YYYY-MM"
  label: string; // "Aug"
  total: number;
  // Still running: its amounts are so far, not final.
  current: boolean;
}

export interface TrendSeries {
  key: string;
  category: string;
  color: string;
  // One per month, aligned with CategoryTrend.months.
  amounts: number[];
  total: number;
}

export interface CategoryTrend {
  months: TrendMonth[];
  // Same slicing and colours as the "By category" waffle, ranked over the
  // whole window.
  series: TrendSeries[];
  // Share of the current month that has passed, 0-1.
  elapsed: number;
}

function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1, 1).toLocaleDateString(undefined, { month: "short" });
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function categoryTrend(trend: MonthlyTrendPoint[], now = new Date()): CategoryTrend {
  const byKey = trend.map((point) => {
    const amounts = new Map<string, number>();
    for (const row of point.by_category) {
      const key = categoryKey(row.category);
      amounts.set(key, (amounts.get(key) ?? 0) + parseFloat(row.amount));
    }
    return amounts;
  });

  const windowTotals = new Map<string, number>();
  for (const point of trend) {
    for (const row of point.by_category) {
      windowTotals.set(row.category, (windowTotals.get(row.category) ?? 0) + parseFloat(row.amount));
    }
  }
  const { slices } = breakdownByCategory(
    [...windowTotals].map(([category, amount]) => ({ category, amount: amount.toFixed(2) })),
  );
  const named = new Set(slices.map((s) => s.key));

  const series = slices.map((slice) => ({
    key: slice.key,
    category: slice.category,
    color: slice.color,
    total: slice.amount,
    amounts: byKey.map((amounts) =>
      slice.key === "rest"
        ? [...amounts].reduce((sum, [key, amount]) => (named.has(key) ? sum : sum + amount), 0)
        : (amounts.get(slice.key) ?? 0),
    ),
  }));

  const thisMonth = monthKey(now);
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return {
    months: trend.map((point, i) => ({
      month: point.month,
      label: monthLabel(point.month),
      total: [...byKey[i].values()].reduce((a, b) => a + b, 0),
      current: point.month === thisMonth,
    })),
    series,
    elapsed: now.getDate() / days,
  };
}

// Where a running month lands if it keeps its pace; finished months as is.
export function projectedAmount(amount: number, month: TrendMonth, elapsed: number): number {
  return month.current && elapsed > 0 ? amount / elapsed : amount;
}
