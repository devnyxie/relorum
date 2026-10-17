import type { CategoryAmount } from "@/lib/bank-api";
import { categoryColor, categoryKey, UNCATEGORIZED_COLOR } from "@/lib/expense-categories";

export interface CategorySlice {
  key: string;
  category: string;
  amount: number;
  // Fraction of the breakdown's total, 0-1.
  share: number;
  color: string;
}

export interface CategoryBreakdown {
  total: number;
  // The biggest named categories, then the grey catch-alls by size, then
  // "Everything else" - a grey bucket never outranks a real colour.
  slices: CategorySlice[];
}

// Not "Other": that's a real category users can tag a transaction with.
export const REST_LABEL = "Everything else";

// Catch-alls share one hue, so each gets its own step to stay apart when
// they sit side by side.
const CATCH_ALL_SHADES: Record<string, string> = {
  other: UNCATEGORIZED_COLOR,
  uncategorized: "color-mix(in oklab, var(--muted-foreground) 62%, var(--background))",
  rest: "color-mix(in oklab, var(--muted-foreground) 40%, var(--background))",
};

export function breakdownByCategory(
  rows: CategoryAmount[],
  { maxSlices = 5 }: { maxSlices?: number } = {},
): CategoryBreakdown {
  const parsed = rows
    .map((row) => ({ category: row.category, amount: parseFloat(row.amount) }))
    .filter((row) => row.amount > 0);
  const total = parsed.reduce((sum, row) => sum + row.amount, 0);
  const all = parsed
    .map((row) => ({
      key: categoryKey(row.category),
      category: row.category,
      amount: row.amount,
      share: total > 0 ? row.amount / total : 0,
      color: categoryColor(row.category),
    }))
    .sort((a, b) => b.amount - a.amount);

  const named = all.filter((s) => !(s.key in CATCH_ALL_SHADES));
  // Folding a single category into "Everything else" hides it for nothing.
  const keep = named.length <= maxSlices + 1 ? named.length : maxSlices;
  const tail = named.slice(keep);
  const restAmount = tail.reduce((sum, s) => sum + s.amount, 0);
  const catchAll = [
    ...all.filter((s) => s.key in CATCH_ALL_SHADES),
    ...(tail.length > 0
      ? [{ key: "rest", category: REST_LABEL, amount: restAmount, share: restAmount / total, color: "" }]
      : []),
  ].map((s) => ({ ...s, color: CATCH_ALL_SHADES[s.key] }));
  return { total, slices: [...named.slice(0, keep), ...catchAll] };
}
