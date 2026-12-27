import { CalendarClock, Hourglass, Repeat, Wrench, type LucideIcon } from "lucide-react";
import { TODAY, TYPE_META, addDays, fromISO, toISO, type ItemType } from "./domain";
import type { PickFacts } from "./bank-picks";
import type { CreateItemDraft } from "./items-api";
import { timesPerMonth } from "./interval";

// The four item types in the words people think about them in: what the
// thing does, not what it's called in the code.
export interface KindCopy {
  title: string;
  example: string;
  // What the one date the add flow asks for means for this kind.
  dateLabel: string;
  // "range" kinds run out somewhere inside a window; "cadence" kinds repeat
  // on a fixed interval.
  shape: "cadence" | "range";
  icon: LucideIcon;
}

export const KIND_COPY: Record<ItemType, KindCopy> = {
  consumable: { title: TYPE_META.consumable.label, example: "Coffee, filters, detergent", dateLabel: "Last bought", shape: "range", icon: Hourglass },
  subscription: { title: TYPE_META.subscription.label, example: "Streaming, software, memberships", dateLabel: "Next renewal", shape: "cadence", icon: Repeat },
  durable: { title: TYPE_META.durable.label, example: "Water filter, tyres, mattress", dateLabel: "Last replaced", shape: "range", icon: Wrench },
  obligation: { title: TYPE_META.obligation.label, example: "Rent, insurance, car tax", dateLabel: "Due date", shape: "cadence", icon: CalendarClock },
};

export const KIND_ORDER: ItemType[] = ["consumable", "subscription", "durable", "obligation"];

export const kindColorVar = (kind: ItemType) => `var(--type-${kind})`;
export const kindTint = (kind: ItemType, percent: number) => `color-mix(in oklab, var(--type-${kind}) ${percent}%, transparent)`;

// What's being added, before it's saved. amount stays the raw input text.
export interface ItemDraft {
  name: string;
  // Typed, so picking from the bank leaves it alone.
  named?: boolean;
  kind: ItemType;
  amount: string;
  date: string;
  intervalDays: number;
  // Chosen, not a default or what the bank measured.
  intervalSet?: boolean;
  rangeMin: number;
  rangeMax: number;
  // Its end when known up front: a loan's last payment, a fixed term; ""
  // for none.
  endsOn: string;
}

const KIND_DEFAULTS: Record<ItemType, { dateOffset: number; intervalDays: number; rangeMin: number; rangeMax: number }> = {
  consumable: { dateOffset: 0, intervalDays: 30, rangeMin: 25, rangeMax: 35 },
  subscription: { dateOffset: 30, intervalDays: 30, rangeMin: 28, rangeMax: 32 },
  durable: { dateOffset: 0, intervalDays: 182, rangeMin: 150, rangeMax: 210 },
  obligation: { dateOffset: 30, intervalDays: 30, rangeMin: 28, rangeMax: 32 },
};

export function newItemDraft(kind: ItemType, name = "", amount = ""): ItemDraft {
  const d = KIND_DEFAULTS[kind];
  return { name, kind, amount, date: toISO(addDays(TODAY, d.dateOffset)), intervalDays: d.intervalDays, rangeMin: d.rangeMin, rangeMax: d.rangeMax, endsOn: "" };
}

// Switching kind keeps what was typed and swaps in a schedule that makes sense for it.
export function withKind(draft: ItemDraft, kind: ItemType): ItemDraft {
  return { ...newItemDraft(kind, draft.name, draft.amount), named: draft.named };
}

const nextAfter = (lastSeen: string, intervalDays: number) => toISO(addDays(lastSeen ? fromISO(lastSeen) : TODAY, intervalDays));

// Choosing how often it repeats. From the bank, the next date is counted
// from the last charge; by hand it's the user's own and stays.
export function withInterval(draft: ItemDraft, intervalDays: number, facts: PickFacts | null): ItemDraft {
  return { ...draft, intervalDays, intervalSet: true, date: facts ? nextAfter(facts.lastSeen, intervalDays) : draft.date };
}

// A new pick replaces what the last one filled in, never what was typed.
export function repick(draft: ItemDraft, facts: PickFacts, kind?: ItemType): ItemDraft {
  const next = draftFromPick(facts, kind);
  return draft.named && draft.name.trim() ? { ...next, name: draft.name, named: true } : next;
}

// The same payee followed another way: what was chosen in the form stays.
export function rescope(draft: ItemDraft, facts: PickFacts): ItemDraft {
  const next = { ...repick(draft, facts, draft.kind), endsOn: draft.endsOn };
  return draft.intervalSet ? withInterval(next, draft.intervalDays, facts) : next;
}

// What the bank already knows about a pick, as a draft of the kind it most
// likely is (the server's guess).
export function draftFromPick(facts: PickFacts, kind: ItemType = facts.suggestedType): ItemDraft {
  const interval = Math.max(1, Math.round(facts.intervalDays ?? KIND_DEFAULTS[kind].intervalDays));
  const range = KIND_COPY[kind].shape === "range";
  const defaults = KIND_DEFAULTS[kind];
  return {
    name: facts.name,
    kind,
    amount: String(Math.round(facts.amount * 100) / 100),
    date: nextAfter(facts.lastSeen, range ? 0 : interval),
    intervalDays: interval,
    rangeMin: facts.intervalDays ? Math.max(1, Math.round(interval * 0.8)) : defaults.rangeMin,
    rangeMax: facts.intervalDays ? Math.max(2, Math.round(interval * 1.2)) : defaults.rangeMax,
    endsOn: "",
  };
}

export function parseAmount(raw: string): number | null {
  const n = Number.parseFloat(raw.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function cycleDays(draft: ItemDraft): number {
  return KIND_COPY[draft.kind].shape === "cadence" ? draft.intervalDays : Math.round((draft.rangeMin + draft.rangeMax) / 2);
}

// Same formula as monthlyEquivalent in lib/domain.ts, so the number the add
// flow shows is the one Home will add to its total.
export function draftMonthlyCost(draft: ItemDraft): number | null {
  const amount = parseAmount(draft.amount);
  return amount == null ? null : amount * timesPerMonth(cycleDays(draft));
}

// What the new item adds to the monthly total once saved. A whole shop
// counts its real recent spend, as Home will.
export function newItemMonthlyCost(draft: ItemDraft, facts: PickFacts | null): number | null {
  return facts?.monthlySpend ?? draftMonthlyCost(draft);
}

// Subscriptions and bills need a price to be saved; things that run out or
// wear out can go without one.
export function isDraftComplete(draft: ItemDraft): boolean {
  if (!draft.name.trim()) return false;
  return KIND_COPY[draft.kind].shape === "range" || parseAmount(draft.amount) != null;
}

// An item started from the bank takes its dates, price and currency from
// its charges; the draft still says what kind it is and its rhythm. A
// manual one is priced in currency.
export function toCreateDraft(draft: ItemDraft, facts: PickFacts | null, currency: string): CreateItemDraft {
  const name = draft.name.trim();
  const price = parseAmount(draft.amount) ?? undefined;
  const bank = facts?.source;
  const own = bank ? {} : { currency };
  const chosen = bank && draft.intervalSet ? { intervalSet: true } : {};
  // A bill with its last payment known runs its course: paid off.
  const ending = draft.endsOn ? { endsOn: draft.endsOn, paidOff: draft.kind === "obligation" || undefined } : undefined;
  if (draft.kind === "consumable" || draft.kind === "durable") {
    return { type: draft.kind, name, anchorDate: draft.date, intervalMinDays: draft.rangeMin, intervalMaxDays: draft.rangeMax, price, bank, ending, ...own };
  }
  return { type: draft.kind, name, anchorDate: draft.date, intervalDays: draft.intervalDays, price: price ?? 0, bank, ending, ...own, ...chosen };
}
