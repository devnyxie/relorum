import type { MonthlyTrendPoint } from "@/lib/bank-api";
import { categoryColor, categoryKey } from "@/lib/expense-categories";

// They say the least, so they come last whatever their size. Other is the plain grey.
const CATCH_ALLS = ["other", "uncategorized"];
const UNCATEGORIZED = "color-mix(in oklab, var(--muted-foreground) 62%, var(--background))";

export interface SpendingMonth {
  key: string; // "YYYY-MM"
  name: string;
  short: string;
  // Still running, so never drawn as a finished month.
  current: boolean;
  total: number;
  // By category key.
  amounts: Record<string, number>;
}

export interface SpendingCategory {
  key: string;
  category: string;
  color: string;
}

export interface SpendingHistory {
  // Oldest first; the last is this month.
  months: SpendingMonth[];
  // Ranked over all months, so a color keeps its place along the river.
  categories: SpendingCategory[];
}

export const amountOf = (month: SpendingMonth, category: string | null) =>
  category === null ? month.total : (month.amounts[category] ?? 0);

function monthName(month: string, style: "long" | "short"): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1, 1).toLocaleDateString(undefined, { month: style });
}

export function spendingHistory(trend: MonthlyTrendPoint[]): SpendingHistory {
  const overall = new Map<string, SpendingCategory & { amount: number }>();
  for (const { category, amount } of trend.flatMap((point) => point.by_category)) {
    const key = categoryKey(category);
    const seen = overall.get(key) ?? { key, category, color: key === "uncategorized" ? UNCATEGORIZED : categoryColor(category), amount: 0 };
    overall.set(key, { ...seen, amount: seen.amount + parseFloat(amount) });
  }
  const categories = [...overall.values()]
    .filter((c) => c.amount > 0)
    .sort((a, b) => CATCH_ALLS.indexOf(a.key) - CATCH_ALLS.indexOf(b.key) || b.amount - a.amount)
    .map(({ key, category, color }) => ({ key, category, color }));

  return {
    categories,
    months: trend.map((point, i) => {
      const amounts: Record<string, number> = {};
      let total = 0;
      for (const row of point.by_category) {
        const key = categoryKey(row.category);
        const amount = parseFloat(row.amount);
        amounts[key] = (amounts[key] ?? 0) + amount;
        total += amount;
      }
      return {
        key: point.month,
        name: monthName(point.month, "long"),
        short: monthName(point.month, "short"),
        current: i === trend.length - 1,
        total,
        amounts,
      };
    }),
  };
}

export interface MonthCategory extends SpendingCategory {
  amount: number;
}

// Everything one month was spent on, by that month's own amounts.
export const monthCategories = ({ categories }: SpendingHistory, month: SpendingMonth): MonthCategory[] =>
  categories
    .map((c) => ({ ...c, amount: amountOf(month, c.key) }))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);

// How many categories the fullest month has.
export const longestMonth = (history: SpendingHistory) => Math.max(...history.months.map((m) => monthCategories(history, m).length));
