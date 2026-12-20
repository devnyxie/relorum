import type { Money } from "./bank-api";
import { currentPrice, type Wish } from "./wishes-api";

// Whether a wish fits the money that's free, in the primary currency:
// what's still missing (its price less what's set aside for it) against
// Flexible's ready-now amount, which already leaves bills, money set aside
// and the cushion alone. Short of it, how many months the usual monthly
// extra takes.
export type Affordability =
  | { kind: "unpriced" }
  // No Flexible number yet (no payday set, too little history) or no rate.
  | { kind: "unknown" }
  | { kind: "fits"; missing: number; spare: number }
  | { kind: "months"; missing: number; months: number }
  // Doesn't fit and nothing's left over most months to close the gap;
  // short is how far beyond what's free it is.
  | { kind: "stretch"; missing: number; short: number };

export function affordability(wish: Wish, money: Money | null): Affordability {
  const price = currentPrice(wish);
  if (price == null) return { kind: "unpriced" };
  const flexible = money?.flexible;
  if (!flexible || wish.primaryRate == null) return { kind: "unknown" };

  const missing = Math.max(0, (price - parseFloat(wish.progress)) * wish.primaryRate);
  const readyNow = parseFloat(flexible.ready_now);
  if (missing <= readyNow) return { kind: "fits", missing, spare: readyNow - missing };

  const extra = flexible.monthly_extra != null ? parseFloat(flexible.monthly_extra) : 0;
  const short = missing - readyNow;
  if (extra <= 0) return { kind: "stretch", missing, short };
  return { kind: "months", missing, months: Math.ceil(short / extra) };
}

// Waiting it out: the cooling-off day is still ahead.
export function coolingOff(wish: Wish, today: string): boolean {
  return wish.decideAfter != null && wish.decideAfter > today;
}

const PRIORITY_ORDER = { high: 0, normal: 1, low: 2 } as const;

// Most wanted first, then oldest.
export function byPriority(a: Wish, b: Wish): number {
  return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.createdAt.localeCompare(b.createdAt);
}

// How the current price moved since it was first noted, as a fraction:
// -0.1 is 10% cheaper. Null with a single price.
export function priceChange(wish: Wish): number | null {
  if (wish.prices.length < 2) return null;
  const from = parseFloat(wish.prices[0].amount);
  const to = currentPrice(wish)!;
  return from > 0 ? (to - from) / from : null;
}
