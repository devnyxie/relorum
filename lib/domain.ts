import type { PaletteColor } from "./palette";
import type { Photo } from "./photos";
import { timesPerMonth } from "./interval";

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
  // recalibrate from, regardless of its position in the list. A bank charge
  // can always be taken off.
  deletable: boolean;
  // A bank charge: its date and amount are the bank's.
  fromBank: boolean;
  // price is in currency (the charge's own); primaryPrice is it in the
  // primary currency at that day's rate, absent when no rate covers it.
  currency: string;
  primaryPrice?: number;
}

// What an item follows at the bank: a bill, or every charge from one shop.
// Charges it follows arrive in its history by themselves (see
// server/items/charges.go).
// One stretch an item is out, any kind (see server/items/ending.go): from
// endsOn, its last day in effect, until resumesOn (absent: for good). Its
// history stays.
export interface Ending {
  id: string;
  endsOn: string; // ISO yyyy-mm-dd
  resumesOn?: string;
  // A subscription cancelled with its provider: nothing more is due.
  cancelledOn?: string;
  // A bill that ran its course, not one stopped early.
  paidOff: boolean;
  notes?: string;
  // Still ahead or in effect, rather than history.
  open: boolean;
}

// Server-derived from the open ending and today. "active" includes an item
// whose end is still ahead of what it's due; "ending" has nothing more due
// but is in effect until its end; "paused" comes back on resumesOn.
export type Lifecycle = "active" | "ending" | "paused" | "ended";

// A payee the item follows at the bank (server/items/rules.go).
export interface ItemRule {
  id: string;
  payee: string;
  // The amounts it takes, in currency; null takes any.
  amountMin: number | null;
  amountMax: number | null;
  currency: string;
  // Asks about each new charge until enough were confirmed (settled).
  checkEach: boolean;
  settled: boolean;
  // Asks about the payee's charges near, but outside, its amounts.
  askOutside: boolean;
  // Amounts learned from charges (with slack); false once set by hand.
  learned: boolean;
  // Whose charges it follows; null for every account.
  account: { name: string; bank: string } | null;
}

// A charge from a followed payee the item won't take without a yes.
export interface ChargeQuestion {
  transactionId: string;
  ruleId: string;
  date: string;
  amount: number;
  currency: string;
  payee: string;
  // check: the payee is still being checked; amount: outside the usual
  // amount; unusual: far from what it usually charges.
  reason: "check" | "amount" | "unusual";
}

export interface Item {
  id: string;
  name: string;
  type: ItemType;
  tags: Tag[];
  avgIntervalDays: number;
  // Chosen by hand, so the bank's charges don't move it.
  intervalSet: boolean;
  // Only present for consumable/durable items with a real stored range -
  // absent for subscription/obligation (fixed cadence). Gauge rendering
  // (stockPercent/stockPhase below) gates on presence of both, not on
  // item.type.
  intervalMinDays?: number;
  intervalMaxDays?: number;
  // Real current stock quantity, derived server-side from item_events
  // (purchases minus real usage minus manual corrections - see
  // server/items.go's currentStockCount/enrichItems). Always 0 for
  // subscription/obligation.
  stockCount: number;
  lastLogged: string | null; // ISO yyyy-mm-dd; null for a bill or subscription with nothing paid yet
  // null once nothing more is due; a paused item's is the day it resumes.
  predictedNext: string | null; // ISO yyyy-mm-dd
  lifecycle: Lifecycle;
  // Newest first; only the first can be open.
  endings: Ending[];
  // A bank charge dated in a stretch it's out.
  chargeAfterEndId?: string;
  // Markdown document rendered on the item's own page (GitHub-style
  // formatting).
  page?: string;
  // A stable, explicitly-set price - separate from history[]'s sparse
  // per-log prices. What monthlyEquivalent reads; monthlySpendByType
  // deliberately keeps reading real logged prices only (see both below).
  price?: number;
  history: HistoryEvent[];
  rules: ItemRule[];
  questions: ChargeQuestion[];
  // Set for an item following a whole shop: an average month of its real
  // charges, which is what it costs (see monthlyEquivalent).
  monthlySpend?: number;
  // Server-computed - do not re-derive these client-side. showInPlanning is
  // the resolved auto/always/never rule (server/items/core.go's
  // ShowInPlanning): whether Calendar/Due Soon/any future planning view
  // should surface this item. planningVisibility is the raw override value,
  // shipped so an edit form can display the current setting.
  showInPlanning: boolean;
  planningVisibility: PlanningVisibility;
  // "estimated" means a bank-fed item has fewer than 2 charges yet, so its
  // rhythm is a guess, not a measurement - UI should badge it rather than
  // present it as fact.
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
  photo?: Photo;
  // When the owner last opened this item (drawer or page), RFC 3339; null
  // if never.
  lastViewedAt: string | null;
  // Set while pinned to the sidebar, RFC 3339; pins list in this order.
  pinnedAt: string | null;
  // price and monthlySpend are in currency (its bank account's, or the
  // primary currency it was made in). primaryRate converts them to the
  // primary currency at today's rate; null when no rate covers it.
  currency: string;
  primaryRate: number | null;
}

export const TYPE_META: Record<
  ItemType,
  { label: string; colorVar: string; dotClass: string; textClass: string }
> = {
  consumable: {
    label: "Runs out",
    colorVar: "var(--type-consumable)",
    dotClass: "bg-type-consumable",
    textClass: "text-type-consumable",
  },
  subscription: {
    label: "Charges regularly",
    colorVar: "var(--type-subscription)",
    dotClass: "bg-type-subscription",
    textClass: "text-type-subscription",
  },
  durable: {
    label: "Wears out",
    colorVar: "var(--type-durable)",
    dotClass: "bg-type-durable",
    textClass: "text-type-durable",
  },
  obligation: {
    label: "Falls due",
    colorVar: "var(--type-obligation)",
    dotClass: "bg-type-obligation",
    textClass: "text-type-obligation",
  },
};

export interface Tag {
  id: string;
  name: string;
  color: PaletteColor;
}

export interface TagWithCount extends Tag {
  itemCount: number;
}

// Offered while someone has no tags of their own; a tag only exists once used.
export const SUGGESTED_TAGS = ["Household", "Health", "Digital", "Home", "Finance", "Transport", "Car", "Shared", "Business"];

export function matchesTagFilter(item: Pick<Item, "tags">, filter: string | null): boolean {
  if (!filter) return true;
  return item.tags.some((t) => t.id === filter);
}

export interface TagSummary {
  count: number;
  monthly: number;
  // Adds up items in another currency than the primary one, so approximate.
  converted: boolean;
}

// How many items carry each tag (plus the overall total under null) and
// what they cost a month, in the primary currency. An item with two tags
// counts toward both, so the per-tag totals can add up to more than the
// overall one.
export function tagSummaries(items: Item[], primaryCurrency: string): Map<string | null, TagSummary> {
  const out = new Map<string | null, TagSummary>();
  const add = (key: string | null, monthly: number, converted: boolean) => {
    const s = out.get(key) ?? { count: 0, monthly: 0, converted: false };
    out.set(key, { count: s.count + 1, monthly: s.monthly + monthly, converted: s.converted || converted });
  };
  for (const item of items) {
    const monthly = primaryMonthly(item);
    const converted = monthly > 0 && item.currency !== primaryCurrency;
    add(null, monthly, converted);
    for (const tag of item.tags) add(tag.id, monthly, converted);
  }
  return out;
}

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

// The end still ahead or in effect, if any - also for an active item, whose
// end comes after what it's still due.
export function openEnding(item: Pick<Item, "endings">): Ending | null {
  const first = item.endings[0];
  return first?.open ? first : null;
}

// The date an item is next about: what it's due, the day it ends when
// nothing more is, or the day it comes back. null once it has ended.
export function scheduleDate(item: Pick<Item, "predictedNext" | "lifecycle" | "endings">): string | null {
  if (item.lifecycle === "ending") return openEnding(item)?.endsOn ?? null;
  return item.predictedNext;
}

// Whether the item still costs anything from here on.
export function isRunning(item: Pick<Item, "lifecycle">): boolean {
  return item.lifecycle === "active";
}

export type DueTone = "overdue" | "soon" | "ok";

// Where an item stands against its next due date: how many days are left
// (negative when overdue), and how far through the current cycle it is
// (0 just paid, 1 due or late). null when nothing more is expected.
export function dueStatus(item: Pick<Item, "predictedNext" | "avgIntervalDays">): {
  days: number;
  tone: DueTone;
  progress: number;
} | null {
  if (item.predictedNext === null) return null;
  const days = diffDays(fromISO(item.predictedNext), TODAY);
  const tone: DueTone = days < 0 ? "overdue" : days <= 3 ? "soon" : "ok";
  const progress = Math.min(1, Math.max(0, 1 - days / Math.max(item.avgIntervalDays, 1)));
  return { days, tone, progress };
}

export type DueChipTone = "overdue" | "soon" | "far" | "ending" | "ended";

const CHIP_RELATIVE_WINDOW_DAYS = 7;

// The one status chip every item surface shows. Wording is relative while the
// date is close ("in 3 days") and a plain date once it is far, because
// "in 23 days" makes people do maths and "Oct 25" does not. Emphasis grows as
// the date nears. Once nothing more is due it says when it ends, comes back,
// or ended instead.
export function dueChip(item: Pick<Item, "predictedNext" | "lifecycle" | "endings">): {
  label: string;
  tone: DueChipTone;
} {
  const ending = openEnding(item);
  if (item.lifecycle === "ending" && ending) return { label: `Ends ${shortDate(ending.endsOn)}`, tone: "ending" };
  if (item.lifecycle === "paused" && item.predictedNext) return { label: `Back ${shortDate(item.predictedNext)}`, tone: "ending" };
  if (item.lifecycle === "ended" && ending) {
    return { label: `${ending.paidOff ? "Paid off" : "Ended"} ${shortDate(ending.endsOn)}`, tone: "ended" };
  }
  if (item.predictedNext === null) return { label: "", tone: "far" };
  const days = diffDays(fromISO(item.predictedNext), TODAY);
  if (days < 0) return { label: `${-days} ${days === -1 ? "day" : "days"} late`, tone: "overdue" };
  if (days === 0) return { label: "Today", tone: "soon" };
  if (days === 1) return { label: "Tomorrow", tone: "soon" };
  if (days <= CHIP_RELATIVE_WINDOW_DAYS) return { label: `in ${days} days`, tone: "soon" };
  return { label: shortDate(item.predictedNext), tone: "far" };
}

export function shortDate(iso: string): string {
  const d = fromISO(iso);
  return `${monthShort(d.getMonth())} ${d.getDate()}`;
}

// shortDate, with the year when it isn't this one: "Dec 13, 2028".
export function withYear(iso: string): string {
  const year = fromISO(iso).getFullYear();
  return year === new Date().getFullYear() ? shortDate(iso) : `${shortDate(iso)}, ${year}`;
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
// An item following a whole shop costs its real spend instead
// (item.monthlySpend): shop visits are days apart, so stretching one receipt
// over that gap would overstate a month tenfold.
// An item with nothing more due costs nothing more, even while still in
// effect.
export function monthlyEquivalent(item: Item): number {
  if (!isRunning(item)) return 0;
  if (item.monthlySpend != null) return item.monthlySpend;
  if (item.price == null) return 0;
  return item.price * timesPerMonth(item.avgIntervalDays);
}

// An item's amount in the primary currency, for sums and comparisons
// across items; undefined when no rate covers the item's currency.
export function inPrimary(item: Item, amount: number): number | undefined {
  return item.primaryRate == null ? undefined : amount * item.primaryRate;
}

// monthlyEquivalent in the primary currency, what every total adds up. An
// item no rate covers can't be added, so it counts as nothing.
export function primaryMonthly(item: Item): number {
  return inPrimary(item, monthlyEquivalent(item)) ?? 0;
}

// Overdue items count: they're still to pay.
export function dueWithinDays(items: Item[], days: number): number {
  return items.filter(
    (i) => i.showInPlanning && i.predictedNext !== null && diffDays(fromISO(i.predictedNext), TODAY) <= days,
  ).length;
}

export interface MonthlySpend {
  key: string; // YYYY-MM
  label: string; // e.g. "Mar"
  byType: Record<ItemType, number>;
  total: number;
}

// Buckets actual logged spend (not the monthly-equivalent estimate) by
// calendar month, using each history event's real price (in the display
// currency, at its day's rate) and date. The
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
      if (event.primaryPrice == null) continue;
      const d = fromISO(event.date);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const bucket = buckets.get(key);
      if (!bucket) continue;
      bucket[item.type] += event.primaryPrice;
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
    item.predictedNext !== null &&
    item.history.length > 0 &&
    diffDays(fromISO(item.predictedNext), today) > 0
  );
}

// A bank-fed subscription whose charge is this many days late has likely
// been cancelled at the provider.
const MISSED_CHARGE_GRACE_DAYS = 7;

export function missedCharge(item: Item): boolean {
  if (item.type !== "subscription" || item.lifecycle !== "active" || !isBankFed(item)) return false;
  const status = dueStatus(item);
  return status !== null && status.days < -MISSED_CHARGE_GRACE_DAYS;
}

// A bank-fed item the bank still charges, so deleting it here doesn't stop
// the payments. Returns the latest charge, or null.
// Money an entry stands for: anything priced except a stock correction, in
// the item's own currency (a consumable's price rides on its "Used" entry).
export function isSpendEvent(e: HistoryEvent, currency: string): boolean {
  return e.price != null && e.kind !== "adjustment" && e.currency === currency;
}

// The newest entry that cost money - history is newest first.
export function lastSpend(item: Item): HistoryEvent | undefined {
  return item.history.find((e) => isSpendEvent(e, item.currency));
}

export function stillCharged(item: Item): HistoryEvent | null {
  if (!isBankFed(item) || item.lifecycle !== "active") return null;
  const latest = item.history.find((e) => e.fromBank);
  if (!latest) return null;
  return diffDays(TODAY, fromISO(latest.date)) <= item.avgIntervalDays + MISSED_CHARGE_GRACE_DAYS ? latest : null;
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

// A wish's next auto-save landing on `date`. Not an Occurrence: a wish
// isn't an Item, and the server already worked out the one next date per
// wish, so this is a same-day check, not a recurrence to expand.
export function wishContributionsOn(
  wishes: {
    id: string;
    name?: string;
    iconKey?: string;
    customIconId?: string;
    nextContribution?: { date: string; amount: string };
  }[],
  date: Date,
): { id: string; name?: string; iconKey?: string; customIconId?: string; amount: string }[] {
  return wishes
    .filter((w) => w.nextContribution && sameDay(fromISO(w.nextContribution.date), date))
    .map((w) => ({
      id: w.id,
      name: w.name,
      iconKey: w.iconKey,
      customIconId: w.customIconId,
      amount: w.nextContribution!.amount,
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

// An item following a bill or a shop: its charges, price and rhythm come
// from the bank, so there's nothing to log or set by hand.
export function isBankFed(item: Item): boolean {
  return item.rules.length > 0;
}

// How an item's amounts arrive: what it follows at the bank, or by hand.
export function trackingLabel(item: Item): string {
  return item.rules.length ? item.rules.map((r) => r.payee).join(", ") : "Manual";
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
function daysSinceLogged(item: Item, today: Date): number {
  return item.lastLogged ? diffDays(today, fromISO(item.lastLogged)) : 0;
}

export function stockPhase(item: Item, today: Date = TODAY): StockPhase {
  const min = item.intervalMinDays ?? 0;
  const max = item.intervalMaxDays ?? 0;
  const elapsed = daysSinceLogged(item, today);
  if (elapsed <= min) return "full";
  if (elapsed > max) return "overrun";
  return "draining";
}

export function stockPercent(item: Item, today: Date = TODAY): number {
  const min = item.intervalMinDays ?? 0;
  const max = item.intervalMaxDays ?? 0;
  const elapsed = daysSinceLogged(item, today);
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
  return max - daysSinceLogged(item, today);
}

// All occurrences (predicted-next + logged history) that land on `date`.
// Multiple logged events for the same item on the same day collapse into
// one "logged" occurrence with `count` set - see Occurrence.count.
export function occurrencesOn(items: Item[], date: Date): Occurrence[] {
  const out: Occurrence[] = [];
  for (const item of items) {
    if (!item.showInPlanning) continue;
    if (item.predictedNext !== null && sameDay(fromISO(item.predictedNext), date)) {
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

// The next N items to pay, by due date: overdue ones first.
export function upcoming(items: Item[], n: number): Item[] {
  return items
    .filter((i): i is Item & { predictedNext: string } => i.showInPlanning && i.predictedNext !== null)
    .sort((a, b) => fromISO(a.predictedNext).getTime() - fromISO(b.predictedNext).getTime())
    .slice(0, n);
}

