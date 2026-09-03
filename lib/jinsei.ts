export type ItemType = "consumable" | "subscription" | "durable" | "obligation";

export type EventKind = "purchase" | "replacement" | "renewal" | "payment" | "backup";

export interface HistoryEvent {
  id: string;
  date: string; // ISO yyyy-mm-dd
  kind: EventKind;
  price?: number;
  notes?: string;
}

export interface BankLink {
  id: string;
  pattern: string;
  cleanName?: string;
}

export interface Item {
  id: string;
  name: string;
  type: ItemType;
  category: string;
  avgIntervalDays: number;
  // Only present for consumable/durable items with a real stored range -
  // absent for subscription/obligation (fixed cadence) and for bank-linked
  // items with live-matched transactions. Gauge rendering (stockPercent/
  // stockPhase below) gates on presence of both, not on item.type.
  intervalMinDays?: number;
  intervalMaxDays?: number;
  // Number of spare units bought but not started yet - can be more than
  // one (e.g. bought 3 toothpastes in one trip). Always 0 for
  // subscription/obligation and for bank-linked items with live-matched
  // transactions, same as the interval fields above.
  backupCount: number;
  lastLogged: string; // ISO yyyy-mm-dd
  predictedNext: string; // ISO yyyy-mm-dd
  notes?: string;
  // A stable, explicitly-set price - separate from history[]'s sparse
  // per-log prices. What monthlyEquivalent reads; monthlySpendByType
  // deliberately keeps reading real logged prices only (see both below).
  price?: number;
  history: HistoryEvent[];
  // True once the item has one or more linked bank-payment patterns - its
  // recurrence/history is then tracked automatically from real bank
  // transactions instead of manual logging (see lib/items-api.ts).
  bankLinked: boolean;
  bankLinks: BankLink[];
}

export const TYPE_META: Record<
  ItemType,
  { label: string; colorVar: string; dotClass: string; textClass: string }
> = {
  consumable: {
    label: "consumable",
    colorVar: "var(--type-consumable)",
    dotClass: "bg-type-consumable",
    textClass: "text-type-consumable",
  },
  subscription: {
    label: "subscription",
    colorVar: "var(--type-subscription)",
    dotClass: "bg-type-subscription",
    textClass: "text-type-subscription",
  },
  durable: {
    label: "durable",
    colorVar: "var(--type-durable)",
    dotClass: "bg-type-durable",
    textClass: "text-type-durable",
  },
  obligation: {
    label: "obligation",
    colorVar: "var(--type-obligation)",
    dotClass: "bg-type-obligation",
    textClass: "text-type-obligation",
  },
};

export interface Category {
  id: string;
  name: string;
}

export const CATEGORIES: Category[] = [
  { id: "household", name: "Household" },
  { id: "health", name: "Health & care" },
  { id: "digital", name: "Digital" },
  { id: "home", name: "Home & tech" },
  { id: "finance", name: "Finance" },
  { id: "transport", name: "Transport" },
];

/* ----------------------------- date helpers ----------------------------- */

// The real current date - items are real, backend-persisted data now
// (see lib/items-api.ts), not seeded mock data anchored to a fixed date.
export const TODAY = new Date();

export function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function fromISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

export function diffDays(a: Date, b: Date): number {
  const ms = startOfDay(a).getTime() - startOfDay(b).getTime();
  return Math.round(ms / 86400000);
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function monthName(i: number): string {
  return MONTHS[i];
}

export function monthShort(i: number): string {
  return MONTHS_SHORT[i];
}

// Mon–Sun week labels
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Returns the Monday on/before the given date.
export function startOfWeek(d: Date): Date {
  const day = (d.getDay() + 6) % 7; // 0 = Monday
  return addDays(startOfDay(d), -day);
}

// Builds the 6x7 grid (Mon-first) covering the month of `d`.
export function monthGrid(d: Date): Date[] {
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const start = startOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function relativeLabel(iso: string): string {
  const n = diffDays(fromISO(iso), TODAY);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  if (n > 1 && n < 7) return `in ${n} days`;
  if (n >= 7 && n < 14) return "in 1 week";
  if (n >= 14) return `in ${Math.round(n / 7)} weeks`;
  if (n < -1) return `${Math.abs(n)} days ago`;
  return "";
}

export function shortDate(iso: string): string {
  const d = fromISO(iso);
  return `${monthShort(d.getMonth())} ${d.getDate()}`;
}

export function agoLabel(iso: string): string {
  const n = diffDays(TODAY, fromISO(iso));
  if (n === 0) return "Today";
  if (n === 1) return "Yesterday";
  if (n < 0) return `In ${Math.abs(n)} days`;
  return `${n} days ago`;
}

// Defaults to USD only when no user (or a user whose currency hasn't
// loaded yet) is available - every real call site has a signed-in user by
// the time money is actually shown.
export function formatPrice(p?: number, currency = "USD"): string {
  if (p == null) return "";
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(p);
}

// Normalizes an item's stable price to a monthly figure so items with
// different cadences (a weekly coffee refill vs. an annual subscription) can
// be summed or compared on one scale. Reads item.price (explicitly set at
// creation/edit), not history[0]'s price - the most recent *log* often has
// no price at all (the quick Log button never asks for one), which would
// otherwise zero this out the moment an item's logged even once.
export function monthlyEquivalent(item: Item): number {
  if (item.price == null) return 0;
  return item.price * (30 / item.avgIntervalDays);
}

export function dueWithinDays(items: Item[], days: number): number {
  return items.filter((i) => {
    const n = diffDays(fromISO(i.predictedNext), TODAY);
    return n >= 0 && n <= days;
  }).length;
}

export interface MonthlySpend {
  key: string; // YYYY-MM
  label: string; // e.g. "Mar"
  byType: Record<ItemType, number>;
  total: number;
}

// Buckets actual logged spend (not the monthly-equivalent estimate) by
// calendar month, using each history event's real price and date. The
// rightmost bucket is the last *complete* month before TODAY, so an
// in-progress current month never shows up looking artificially low.
export function monthlySpendByType(items: Item[], monthsBack = 4): MonthlySpend[] {
  const anchor = addMonths(TODAY, -1);
  const months = Array.from({ length: monthsBack }, (_, i) => {
    const d = addMonths(anchor, -(monthsBack - 1 - i));
    return {
      key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      label: monthShort(d.getMonth()),
    };
  });

  const empty = (): Record<ItemType, number> => ({
    consumable: 0,
    subscription: 0,
    durable: 0,
    obligation: 0,
  });
  const buckets = new Map(months.map((m) => [m.key, empty()]));

  for (const item of items) {
    for (const event of item.history) {
      if (event.price == null) continue;
      const d = fromISO(event.date);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const bucket = buckets.get(key);
      if (!bucket) continue;
      bucket[item.type] += event.price;
    }
  }

  return months.map((m) => {
    const byType = buckets.get(m.key)!;
    const total = Object.values(byType).reduce((sum, v) => sum + v, 0);
    return { ...m, byType, total };
  });
}

export type CadenceLabel = "Weekly" | "Monthly" | "Seasonal";

export interface CadenceBucket {
  bucket: CadenceLabel;
  count: number;
}

// Buckets items by how often they recur, independent of type or category.
export function cadenceBuckets(items: Item[]): CadenceBucket[] {
  const counts: Record<CadenceLabel, number> = { Weekly: 0, Monthly: 0, Seasonal: 0 };
  for (const item of items) {
    if (item.avgIntervalDays <= 21) counts.Weekly += 1;
    else if (item.avgIntervalDays <= 60) counts.Monthly += 1;
    else counts.Seasonal += 1;
  }
  return (["Weekly", "Monthly", "Seasonal"] as const).map((bucket) => ({
    bucket,
    count: counts[bucket],
  }));
}

export const EVENT_LABELS: Record<EventKind, string> = {
  purchase: "Purchased",
  replacement: "Replaced",
  renewal: "Renewed",
  payment: "Paid",
  backup: "Bought backup",
};

// "Log {noun}" button text on the detail panel, per type - mirrors
// eventKindForType in server/items.go (consumable->purchase,
// subscription->renewal, durable->replacement, obligation->payment).
// Consumable/durable use the "Used"/"Replaced" framing that matches the
// stock gauge - the action always resets the gauge to full, it isn't just
// "logging" an entry.
export const LOG_ACTION_LABELS: Record<ItemType, string> = {
  consumable: "Used",
  subscription: "Log renewal",
  durable: "Replaced",
  obligation: "Log payment",
};

export interface Occurrence {
  item: Item;
  kind: "predicted" | "logged";
  event?: HistoryEvent;
  // Number of logged events collapsed into this occurrence - e.g. buying
  // two packages of coffee in one trip is legitimately two history rows
  // (each can carry its own price/notes), not a mistake to dedupe away,
  // but the calendar should show one "Coffee ×2" pill for that day rather
  // than two stacked identical-looking rows. Undefined/1 for a single log
  // and always undefined for "predicted".
  count?: number;
}

// A predicted occurrence is a genuine estimate only for consumable/durable
// items, learned from average interval - dimming it signals "this is a
// guess." For subscription/obligation, predictedNext is a near-certain
// scheduled renewal/payment date, so it stays full-weight whether predicted
// or already logged (the most actionable thing on the calendar shouldn't
// be the least visible). Logged occurrences are never dimmed for any type.
export function isTentativeOccurrence(o: Occurrence): boolean {
  return o.kind === "predicted" && (o.item.type === "consumable" || o.item.type === "durable");
}

export type StockPhase = "full" | "draining" | "overrun";

// Whether an item has a real stored stock range - gates gauge rendering.
// Presence-based, not type-based: covers subscription/obligation (never
// set), bank-linked consumable/durable (enrichItems intentionally leaves
// these unset for live-matched items), and any not-yet-touched legacy row.
export function hasStockRange(item: Item): boolean {
  return item.intervalMinDays != null && item.intervalMaxDays != null;
}

// Stock gauge model: full (100%) for [0, min] days since last logged, then
// drains linearly to 0% over (min, max], then sits at "overrun" past max
// with nothing logged yet. Derived purely from lastLogged + the stored
// range - there's no separate mutable "current stock" value to keep in
// sync, same pattern as predictedNext/relativeLabel already use.
export function stockPhase(item: Item, today: Date = TODAY): StockPhase {
  const min = item.intervalMinDays ?? 0;
  const max = item.intervalMaxDays ?? 0;
  const elapsed = diffDays(today, fromISO(item.lastLogged));
  if (elapsed <= min) return "full";
  if (elapsed > max) return "overrun";
  return "draining";
}

export function stockPercent(item: Item, today: Date = TODAY): number {
  const min = item.intervalMinDays ?? 0;
  const max = item.intervalMaxDays ?? 0;
  const elapsed = diffDays(today, fromISO(item.lastLogged));
  if (elapsed <= min) return 100;
  if (elapsed >= max) return 0;
  const span = max - min;
  if (span <= 0) return 0; // degenerate zero-width range - treat as a hard cliff
  return Math.round(100 * (1 - (elapsed - min) / span));
}

// Days left until the range's max bound (negative once overrun) - the
// human-readable number the gauge label shows ("~9 days left" / "overdue
// by 3 days").
export function stockDaysLeft(item: Item, today: Date = TODAY): number {
  const max = item.intervalMaxDays ?? 0;
  const elapsed = diffDays(today, fromISO(item.lastLogged));
  return max - elapsed;
}

// All occurrences (predicted-next + logged history) that land on `date`.
// Multiple logged events for the same item on the same day collapse into
// one "logged" occurrence with `count` set - see Occurrence.count.
export function occurrencesOn(items: Item[], date: Date): Occurrence[] {
  const out: Occurrence[] = [];
  for (const item of items) {
    if (sameDay(fromISO(item.predictedNext), date)) {
      out.push({ item, kind: "predicted" });
    }
    const loggedToday = item.history.filter((e) => sameDay(fromISO(e.date), date));
    if (loggedToday.length > 0) {
      out.push({
        item,
        kind: "logged",
        event: loggedToday[0],
        count: loggedToday.length > 1 ? loggedToday.length : undefined,
      });
    }
  }
  return out;
}

// The next N upcoming predicted items, sorted by date (today onward).
export function upcoming(items: Item[], n: number): Item[] {
  return [...items]
    .filter((i) => diffDays(fromISO(i.predictedNext), TODAY) >= 0)
    .sort(
      (a, b) =>
        fromISO(a.predictedNext).getTime() - fromISO(b.predictedNext).getTime(),
    )
    .slice(0, n);
}

export function categoryCounts(items: Item[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const i of items) counts[i.category] = (counts[i.category] ?? 0) + 1;
  return counts;
}
