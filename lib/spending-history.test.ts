import { describe, expect, it } from "vitest";
import type { MonthlyTrendPoint } from "@/lib/bank-api";
import { amountOf, longestMonth, monthCategories, spendingHistory } from "./spending-history";

const point = (month: string, amounts: Record<string, number>): MonthlyTrendPoint => ({
  month,
  by_category: Object.entries(amounts).map(([category, amount]) => ({ category, amount: amount.toFixed(2) })),
});

const YEAR = [
  point("2026-10", { Bills: 3000, Groceries: 900, Shopping: 800, Dining: 700, Transport: 600, Subscriptions: 500, Cash: 400, Entertainment: 300, Health: 20, Services: 10, Uncategorized: 900, Other: 5 }),
  point("2026-11", {}),
  point("2026-12", { Groceries: 500, Bills: 3000, Services: 90, Health: 700.5 }),
];

describe("spendingHistory", () => {
  const history = spendingHistory(YEAR);
  const [october, november, december] = history.months;

  it("keeps every category, biggest over the whole range first and the catch-alls last", () => {
    expect(history.categories.map((c) => c.key)).toEqual(["bills", "groceries", "shopping", "health", "dining", "transport", "subscriptions", "cash", "entertainment", "services", "other", "uncategorized"]);
  });

  it("ranks an opened month by its own amounts and hides none", () => {
    expect(monthCategories(history, december).map((c) => [c.key, c.amount])).toEqual([["bills", 3000], ["health", 700.5], ["groceries", 500], ["services", 90]]);
    expect(monthCategories(history, october).reduce((sum, c) => sum + c.amount, 0)).toBe(october.total);
    expect(monthCategories(history, november)).toEqual([]);
  });

  it("shows every amount once, so the categories add up to the month", () => {
    for (const month of history.months) {
      const sum = history.categories.reduce((acc, c) => acc + amountOf(month, c.key), 0);
      expect(sum).toBeCloseTo(month.total, 2);
    }
    expect(december.total).toBe(4290.5);
  });

  it("keeps a month without spending, and marks only the last as running", () => {
    expect(november.total).toBe(0);
    expect(history.months.map((m) => m.current)).toEqual([false, false, true]);
  });

  it("survives having nothing to show", () => {
    expect(spendingHistory([])).toEqual({ months: [], categories: [] });
  });
});

it("counts the categories of the fullest month, leaving out empty ones", () => {
  const row = (category: string, amount: string) => ({ category, amount });
  const history = spendingHistory([
    { month: "2026-10", by_category: [row("Bills", "10"), row("Dining", "5")] },
    { month: "2026-11", by_category: [row("Bills", "10"), row("Dining", "0"), row("Health", "0")] },
  ]);
  expect(longestMonth(history)).toBe(2);
});
