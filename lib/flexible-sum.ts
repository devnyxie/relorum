import type { FlexibleSummary } from "./bank-api";

export type FlexiblePartKey = "bills" | "everyday" | "margin" | "cushion" | "wishes";

export interface FlexiblePart {
  key: FlexiblePartKey;
  amount: number;
  // How much of it the money there is pays for: all of it, unless running short.
  covered: number;
  // Gone by the lowest day, rather than kept back from what's left then.
  beforeLow: boolean;
}

export interface FlexibleSum {
  // The balance and what else comes in by the lowest day.
  have: number;
  // In the order they're taken off; empty ones are left out.
  parts: FlexiblePart[];
  ready: number;
  // How far have falls short of the parts; 0 when it covers them.
  short: number;
}

export const FLEXIBLE_PART_COLOR: Record<FlexiblePartKey, string> = {
  bills: "var(--expense-bills)",
  everyday: "var(--expense-transport)",
  margin: "var(--expense-shopping)",
  cushion: "var(--expected-spend)",
  wishes: "var(--set-aside)",
};
export const FLEXIBLE_READY_COLOR = "var(--type-consumable)";

const toCents = (amount: string) => Math.round(parseFloat(amount) * 100);
const total = (entries: { amount: string }[]) => entries.reduce((sum, e) => sum + toCents(e.amount), 0);

export const byLow = <T extends { due: string }>(flexible: FlexibleSummary, entries: T[]): T[] =>
  entries.filter((e) => e.due <= flexible.low_date);

// How Flexible gets from the balance to what's ready, one part at a time.
export function flexibleSum(flexible: FlexibleSummary): FlexibleSum {
  const have = toCents(flexible.balance) + total(byLow(flexible, flexible.income_due));
  const amounts: [FlexiblePartKey, number, boolean][] = [
    ["bills", total(byLow(flexible, flexible.bills_due)), true],
    ["everyday", toCents(flexible.everyday_by_low), true],
    ["margin", toCents(flexible.margin_by_low), true],
    ["cushion", toCents(flexible.cushion), false],
    ["wishes", toCents(flexible.set_aside), false],
  ];
  let left = have;
  const parts: FlexiblePart[] = [];
  for (const [key, amount, beforeLow] of amounts) {
    if (amount <= 0) continue;
    parts.push({ key, amount: amount / 100, covered: Math.max(0, Math.min(amount, left)) / 100, beforeLow });
    left -= amount;
  }
  return { have: have / 100, parts, ready: parseFloat(flexible.ready_now), short: Math.max(0, -left) / 100 };
}
