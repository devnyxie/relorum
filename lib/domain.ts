export type ItemType = "consumable" | "subscription" | "durable" | "obligation";

export type EventKind = "purchase" | "consumed" | "replacement" | "renewal" | "payment" | "adjustment";

// Whether an item should surface on a "planning" view (Calendar, Due Soon,
// and any future one) - one column covering any such view rather than a
// flag per surface. "auto" derives the answer from what the item
// structurally is (see Item.showInPlanning); "always"/"never" are explicit
// per-item overrides for the rare case "auto" guesses wrong.
export type PlanningVisibility = "auto" | "always" | "never";

// Whether a predicted date is a real computed average ("measured") or a
// fabricated placeholder cadence ("estimated") - see Item.predictionConfidence.
export type PredictionConfidence = "measured" | "estimated";

export interface HistoryEvent {
  id: string;
  date: string; // ISO yyyy-mm-dd
  kind: EventKind;
  price?: number;
  notes?: string;
  // Server-computed: whether deleting this entry is currently safe (mirrors
  // StockDeleteEvent/CadenceDeleteEvent's own rules) - false for the one row
  // whose removal would break the item's stock ledger or leave nothing to
  // recalibrate from, regardless of its position in the list.
  deletable: boolean;
}

// One payment_series an item is tracked from - see
// docs/ideas/pattern-recognizer.md. An item links to at most one series
// (not a list of free-text patterns like the old item_bank_links model),
// so this is a single optional field on Item below, not an array.
export interface BankLink {
  seriesId: string;
  displayName: string;
  currency: string;
  amountMean: number;
  amountVaries: boolean;
}

// A category/merchant/keyword binding an item tracks instead of one
// specific series - see server/db/migrations/00012_item_bindings.sql and
// lib/items-api.ts's ItemBinding. Deliberately a separate shape from
// BankLink, which names one specific series (seriesId is never optional
// there) and has no equivalent for a binding matching a whole set of
// transactions instead.
export interface ItemBindingInfo {
  kind: "category" | "merchant" | "keyword";
  category?: string;
  merchantId?: string;
  merchantName?: string;
  keyword?: string;
  occurrenceCount: number;
  amountMean: number;
  // Real sum of matching transactions in the trailing 30 days - what
  // monthlyEquivalent reads for a binding instead of extrapolating
  // amountMean by avgIntervalDays (see that function's comment for why).
  monthlySpend: number;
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
  // Real current stock quantity, derived server-side from item_events
  // (purchases minus real usage minus manual corrections - see
  // server/items.go's currentStockCount/enrichItems). Always 0 for
  // subscription/obligation and for bank-linked items with live-matched
  // transactions, same as the interval fields above.
  stockCount: number;
  lastLogged: string; // ISO yyyy-mm-dd
  predictedNext: string; // ISO yyyy-mm-dd
  // Markdown document rendered on the item's own page (GitHub-style
  // formatting - see components/app/markdown-view.tsx).
  page?: string;
  // A stable, explicitly-set price - separate from history[]'s sparse
  // per-log prices. What monthlyEquivalent reads; monthlySpendByType
  // deliberately keeps reading real logged prices only (see both below).
  price?: number;
  history: HistoryEvent[];
  // True once the item is linked to a payment_series - its recurrence/
  // history is then tracked automatically from real bank transactions
  // instead of manual logging (see lib/items-api.ts). bankLink is only
  // present when bankLinked is true.
  bankLinked: boolean;
  bankLink?: BankLink;
  // Present instead of bankLink for a category/merchant/keyword-bound item
  // (see ItemBindingInfo) - bankLinked stays false for these, since they
  // aren't linked to one series, but their price/cadence/history are
  // equally live-derived and equally not manually loggable.
  binding?: ItemBindingInfo;
  // Server-computed - do not re-derive these client-side. showInPlanning is
  // the resolved auto/always/never rule (server/items/core.go's
  // ShowInPlanning): whether Calendar/Due Soon/any future planning view
  // should surface this item. planningVisibility is the raw override value,
  // shipped so an edit form can display the current setting.
  showInPlanning: boolean;
  planningVisibility: PlanningVisibility;
  // "estimated" means predictedNext/avgIntervalDays come from a fabricated
  // placeholder cadence (a binding or brand-new bank-linked series with
  // fewer than 2 real data points), not a real measurement - UI should badge
  // it rather than present it as fact.
  predictionConfidence: PredictionConfidence;
  // Explicit icon override, set via IconPickerModal - undefined means "use
  // the auto-derived icon" (lib/icon-map.ts's resolveItemIcon), today's
  // unchanged default. Mutually exclusive with customIconId - see
  // server/db/migrations/00021_item_icons.sql's tracked_items_icon_chk.
  iconKey?: string;
  // Set instead of iconKey when the user has selected one of their own
  // uploaded icons - see lib/items-api.ts's customIconUrl for how this
  // becomes a renderable <img src>.
  customIconId?: string;
}

export const TYPE_META: Record<
  ItemType,
  { label: string; colorVar: string; dotClass: string; textClass: string }
> = {
  consumable: {
    label: "Consumable",
    colorVar: "var(--type-consumable)",
    dotClass: "bg-type-consumable",
    textClass: "text-type-consumable",
  },
  subscription: {
    label: "Subscription",
    colorVar: "var(--type-subscription)",
    dotClass: "bg-type-subscription",
    textClass: "text-type-subscription",
  },
  durable: {
    label: "Durable",
    colorVar: "var(--type-durable)",
    dotClass: "bg-type-durable",
    textClass: "text-type-durable",
  },
  obligation: {
    label: "Obligation",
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

export type DueTone = "overdue" | "soon" | "ok";

// Where an item stands against its next due date: how many days are left
// (negative when overdue), a short badge label, and how far through the
// current cycle it is (0 just paid, 1 due or late).
export function dueStatus(item: Pick<Item, "predictedNext" | "avgIntervalDays">): {
  days: number;
  tone: DueTone;
  short: string;
  progress: number;
} {
  const days = diffDays(fromISO(item.predictedNext), TODAY);
  const tone: DueTone = days < 0 ? "overdue" : days <= 3 ? "soon" : "ok";
  const short =
    days < 0 ? `${-days}d late` : days === 0 ? "Today" : days === 1 ? "Tomorrow" : `in ${days}d`;
  const progress = Math.min(1, Math.max(0, 1 - days / Math.max(item.avgIntervalDays, 1)));
  return { days, tone, short, progress };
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

// The viewer's language decides separators and placement; the currency decides
// the symbol (narrow: zł, ₽, €, $). No per-currency locale table - any ISO
// 4217 code works. An empty currency (account still loading) renders the bare
// number rather than guessing one.
const formatters = new Map<string, Intl.NumberFormat>();

function moneyFormatter(currency: string, whole: boolean): Intl.NumberFormat {
  const key = `${currency}|${whole}`;
  let f = formatters.get(key);
  if (!f) {
    const digits = whole ? { maximumFractionDigits: 0, minimumFractionDigits: 0 } : {};
    f = currency
      ? new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol", ...digits })
      : new Intl.NumberFormat(undefined, { maximumFractionDigits: whole ? 0 : 2 });
    formatters.set(key, f);
  }
  return f;
}

const affixes = new Map<string, { symbol: string; position: "start" | "end" }>();

// The bare currency symbol and which side of the number the viewer's locale
// puts it, for input addons ($ 10, 10 zł).
export function currencyAffix(currency: string): { symbol: string; position: "start" | "end" } {
  let affix = affixes.get(currency);
  if (!affix) {
    const parts = moneyFormatter(currency, false).formatToParts(1);
    const symbolAt = parts.findIndex((part) => part.type === "currency");
    const integerAt = parts.findIndex((part) => part.type === "integer");
    affix = {
      symbol: parts[symbolAt]?.value ?? currency,
      position: symbolAt === -1 || symbolAt < integerAt ? "start" : "end",
    };
    affixes.set(currency, affix);
  }
  return affix;
}

export function formatPrice(p: number | undefined, currency: string): string {
  if (p == null) return "";
  return moneyFormatter(currency, false).format(p);
}

// formatPrice without the cents, for glanceable lists where exact amounts
// live one tap deeper.
export function formatWholePrice(p: number, currency: string): string {
  return moneyFormatter(currency, true).format(p);
}

// Normalizes an item's stable price to a monthly figure so items with
// different cadences (a weekly coffee refill vs. an annual subscription) can
// be summed or compared on one scale. Reads item.price (explicitly set at
// creation/edit), not history[0]'s price - the most recent *log* often has
// no price at all (the quick Log button never asks for one), which would
// otherwise zero this out the moment an item's logged even once.
//
// For a bank-linked item, item.price/avgIntervalDays are guaranteed live -
// always the linked payment_series' current amount_mean/real cadence, never
// a stale snapshot (see server/items.go's enrichItems and
// 00004_tracked_items.sql). Don't special-case
// item.bankLink.amountMean here; that would just recreate a second,
// independently-driftable source of truth for the same number.
//
// A bank-linked item's avgIntervalDays is a *measured* gap between real
// transaction dates, so this is a literal extrapolation of that measurement,
// not a claim that the item is "really" billed on some rounder cadence - a
// item that happens to post every 25 days is shown at its true 25-day rate,
// even though that reads higher than its raw per-charge amount. (A snap-to-
// nearest-preset version of this was tried and reverted: it can't tell "32
// days is noise around a real monthly bill" apart from "25 days is a
// genuinely different cadence we've only seen twice" without also weighing
// how far off the preset it is and how much history backs the measurement -
// worth revisiting with that nuance, not as a blind nearest-neighbor snap.)
//
// A category/merchant/keyword binding (item.binding) matches every
// transaction in its category, not one bill per cycle - avgIntervalDays
// there measures the gap between routine day-to-day purchases (often <2
// days for something like Groceries), so extrapolating a single purchase's
// price across a 30-day cycle from that gap overstated real spend by an
// order of magnitude (confirmed: a 118 zł Shopping average with a 1-day
// gap was inflating to 3,548 zł/month against ~506 zł of real trailing-30-
// day Shopping spend). item.binding.monthlySpend is the real trailing-30-
// day sum instead - read that for a binding, never the cadence formula.
export function monthlyEquivalent(item: Item, currency: string): number {
  if (item.bankLink && item.bankLink.currency !== currency) return 0;
  if (item.binding) return item.binding.monthlySpend;
  if (item.price == null) return 0;
  return item.price * (30 / item.avgIntervalDays);
}

// The currency an item's own amounts are in: a bank-linked item reports in its
// series' currency, everything else in the user's.
export function itemCurrency(item: Item, userCurrency: string): string {
  return item.bankLink?.currency || userCurrency;
}

export function dueWithinDays(items: Item[], days: number): number {
  return items.filter((i) => {
    if (!i.showInPlanning) return false;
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
  consumed: "Used",
  replacement: "Replaced",
  renewal: "Renewed",
  payment: "Paid",
  adjustment: "Stock corrected",
};

// "Log {noun}" button text on the detail panel, per type - mirrors
// eventKindForType in server/items.go (consumable->consumed,
// subscription->renewal, durable->replacement, obligation->payment).
export const LOG_ACTION_LABELS: Record<ItemType, string> = {
  consumable: "Used",
  subscription: "Log renewal",
  durable: "Replaced",
  obligation: "Log payment",
};

// Subscriptions renew on a fixed schedule - only one renewal should ever be
// logged per period. Locked once a renewal exists, until predictedNext
// actually arrives; correcting a wrong date goes through editing the logged
// history row instead of logging a second one (see server/items.go's
// matching backend guard on POST /items/:id/log). Defaults to a live
// `new Date()`, not the module-load-frozen TODAY above, so a long-lived tab
// unlocks the button at the right moment instead of never.
export function subscriptionRenewalLocked(item: Item, today: Date = new Date()): boolean {
  return (
    item.type === "subscription" &&
    item.history.length > 0 &&
    diffDays(fromISO(item.predictedNext), today) > 0
  );
}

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

// A goal's next auto-save contribution landing on `date`, deliberately
// not folded into Occurrence/occurrencesOn above - a goal isn't an Item
// (no type/category/TYPE_META), and the backend already computed the one
// next date per goal (server/goals/goals.go's nextScheduledDate), so there
// is no recurrence rule to expand here, just a same-day check.
export function goalContributionsOn(
  goals: {
    id: string;
    name: string;
    iconKey?: string;
    customIconId?: string;
    nextContribution?: { date: string; amount: string };
  }[],
  date: Date,
): { id: string; name: string; iconKey?: string; customIconId?: string; amount: string }[] {
  return goals
    .filter((g) => g.nextContribution && sameDay(fromISO(g.nextContribution.date), date))
    .map((g) => ({
      id: g.id,
      name: g.name,
      iconKey: g.iconKey,
      customIconId: g.customIconId,
      amount: g.nextContribution!.amount,
    }));
}

export type StockPhase = "full" | "draining" | "overrun";

// Whether an item has a real stored stock range - gates gauge rendering.
// Presence-based, not type-based: covers subscription/obligation (never
// set), bank-linked consumable/durable (enrichItems intentionally leaves
// these unset for live-matched items), and any not-yet-touched legacy row.
export function hasStockRange(item: Item): boolean {
  return item.intervalMinDays != null && item.intervalMaxDays != null;
}

// Consumable gets a real discrete stockCount-driven gauge (QuantityGauge)
// instead of the day-based StockGauge below - durable keeps the day-based
// gauge (see detail-panel.tsx's gauge branch and the plan doc's reasoning
// for why durable's UI stays unchanged).
export function usesQuantityStock(item: Item): boolean {
  return item.type === "consumable" && hasStockRange(item);
}

export function isOutOfStock(item: Item): boolean {
  return usesQuantityStock(item) && item.stockCount <= 0;
}

// True for either linking mechanism (one series, or a category/merchant/
// keyword binding) - both derive cadence/range/price live server-side
// (see server/items/enrich.go), so neither has anything for manual
// editing to correct.
export function isLinked(item: Item): boolean {
  return item.bankLinked || !!item.binding;
}

export function bindingLabel(binding: ItemBindingInfo): string {
  if (binding.kind === "category") return `Category: ${binding.category}`;
  if (binding.kind === "merchant") return binding.merchantName ?? "Merchant";
  return `Keyword: "${binding.keyword}"`;
}

// How an item's amounts arrive: a bank payment series, a whole
// category/merchant/keyword binding, or typed in by hand.
export function trackingLabel(item: Item): string {
  if (item.binding) return bindingLabel(item.binding);
  if (item.bankLink) return item.bankLink.displayName;
  return "Manual";
}

// Consumable/durable use a stored min/max day range (edited as a range),
// not a fixed cadence preset (edited as a cadence) - see
// cadenceOptionsFor in lib/items-api.ts for the subscription/obligation
// side of this split.
export function isStockType(item: Item): boolean {
  return item.type === "consumable" || item.type === "durable";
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
    if (!item.showInPlanning) continue;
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
    .filter((i) => i.showInPlanning && diffDays(fromISO(i.predictedNext), TODAY) >= 0)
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
