import { CalendarClock, Hourglass, Repeat, Wrench, type LucideIcon } from "lucide-react";
import { type ItemType, TODAY, addDays, diffDays, formatPrice, fromISO, toISO } from "@/lib/domain";

export const SKETCH_CURRENCY = "PLN";

export const KIND_ORDER: ItemType[] = ["consumable", "subscription", "durable", "obligation"];

export interface KindCopy {
  title: string;
  example: string;
  dateLabel: string;
  // "range" kinds (stock) wear out inside a window; "cadence" kinds repeat on a fixed interval.
  shape: "cadence" | "range";
  icon: LucideIcon;
}

export const KIND_COPY: Record<ItemType, KindCopy> = {
  consumable: {
    title: "Runs out",
    example: "Coffee, filters, detergent",
    dateLabel: "Last bought",
    shape: "range",
    icon: Hourglass,
  },
  subscription: {
    title: "Charges regularly",
    example: "Streaming, software, memberships",
    dateLabel: "Next renewal",
    shape: "cadence",
    icon: Repeat,
  },
  durable: {
    title: "Wears out",
    example: "Water filter, tyres, mattress",
    dateLabel: "Last replaced",
    shape: "range",
    icon: Wrench,
  },
  obligation: {
    title: "Falls due",
    example: "Rent, insurance, car tax",
    dateLabel: "Due date",
    shape: "cadence",
    icon: CalendarClock,
  },
};

export interface SketchDraft {
  name: string;
  kind: ItemType;
  amount: string;
  date: string;
  intervalDays: number;
  rangeMin: number;
  rangeMax: number;
}

const KIND_DEFAULTS: Record<ItemType, { dateOffset: number; intervalDays: number; rangeMin: number; rangeMax: number }> = {
  consumable: { dateOffset: -9, intervalDays: 30, rangeMin: 25, rangeMax: 35 },
  subscription: { dateOffset: 9, intervalDays: 30, rangeMin: 28, rangeMax: 32 },
  durable: { dateOffset: -60, intervalDays: 182, rangeMin: 150, rangeMax: 210 },
  obligation: { dateOffset: 14, intervalDays: 30, rangeMin: 28, rangeMax: 32 },
};

export function newDraft(kind: ItemType = "subscription", name = "", amount = ""): SketchDraft {
  const d = KIND_DEFAULTS[kind];
  return {
    name,
    kind,
    amount,
    date: toISO(addDays(TODAY, d.dateOffset)),
    intervalDays: d.intervalDays,
    rangeMin: d.rangeMin,
    rangeMax: d.rangeMax,
  };
}

// Switching kind keeps what the person typed and swaps in a schedule that makes sense for it.
export function withKind(draft: SketchDraft, kind: ItemType): SketchDraft {
  return { ...newDraft(kind, draft.name, draft.amount), kind };
}

export interface Occurrence {
  date: Date;
  spanDays: number;
}

function cycleDays(draft: SketchDraft): number {
  return KIND_COPY[draft.kind].shape === "cadence" ? draft.intervalDays : Math.round((draft.rangeMin + draft.rangeMax) / 2);
}

// Upcoming dates within the horizon. Stock items return a window (min to max) instead of a day.
export function occurrences(draft: SketchDraft, horizonDays = 365): Occurrence[] {
  const anchor = fromISO(draft.date);
  const cycle = Math.max(1, cycleDays(draft));
  const isRange = KIND_COPY[draft.kind].shape === "range";
  const spanDays = isRange ? Math.max(0, draft.rangeMax - draft.rangeMin) : 0;
  const result: Occurrence[] = [];
  for (let n = isRange ? 1 : 0; n < 400; n++) {
    const offset = n * cycle - spanDays / 2;
    const date = addDays(anchor, Math.round(offset));
    if (date < TODAY && !isRange) continue;
    if (Math.round((date.getTime() - TODAY.getTime()) / 86400000) > horizonDays) break;
    if (date >= addDays(TODAY, -1)) result.push({ date, spanDays });
  }
  return result;
}

export function parseAmount(raw: string): number | null {
  const n = Number.parseFloat(raw.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export function yearlyCost(draft: SketchDraft): number | null {
  const amount = parseAmount(draft.amount);
  return amount == null ? null : (amount * 365) / Math.max(1, cycleDays(draft));
}

export function money(n: number): string {
  return formatPrice(n, SKETCH_CURRENCY);
}

export interface SketchPayment {
  id: string;
  merchant: string;
  amount: number;
  kind: ItemType;
  intervalDays: number;
  rangeMin: number;
  rangeMax: number;
  charges: number;
}

export const SKETCH_PAYMENTS: SketchPayment[] = [
  { id: "spotify", merchant: "Spotify Premium", amount: 23.99, kind: "subscription", intervalDays: 30, rangeMin: 28, rangeMax: 32, charges: 14 },
  { id: "tauron", merchant: "Tauron Prąd", amount: 212.4, kind: "obligation", intervalDays: 61, rangeMin: 58, rangeMax: 64, charges: 9 },
  { id: "panorama", merchant: "Panorama Fitness", amount: 129, kind: "obligation", intervalDays: 30, rangeMin: 28, rangeMax: 32, charges: 11 },
  { id: "rossmann", merchant: "Rossmann", amount: 38.4, kind: "consumable", intervalDays: 28, rangeMin: 22, rangeMax: 34, charges: 17 },
  { id: "leroy", merchant: "Leroy Merlin", amount: 89.9, kind: "durable", intervalDays: 180, rangeMin: 150, rangeMax: 210, charges: 3 },
  { id: "orange", merchant: "Orange Flex", amount: 59, kind: "subscription", intervalDays: 30, rangeMin: 28, rangeMax: 32, charges: 18 },
  { id: "icloud", merchant: "Apple iCloud+", amount: 3.99, kind: "subscription", intervalDays: 30, rangeMin: 28, rangeMax: 32, charges: 24 },
  { id: "pzu", merchant: "PZU Ubezpieczenie", amount: 128.5, kind: "obligation", intervalDays: 91, rangeMin: 88, rangeMax: 93, charges: 6 },
  { id: "zabka", merchant: "Żabka Coffee", amount: 12.5, kind: "consumable", intervalDays: 7, rangeMin: 5, rangeMax: 9, charges: 40 },
  { id: "decathlon", merchant: "Decathlon", amount: 249, kind: "durable", intervalDays: 365, rangeMin: 330, rangeMax: 400, charges: 2 },
];

// What an item can follow in the bank instead of being logged by hand.
export type SketchBinding =
  | { kind: "payment"; paymentId: string | null }
  | { kind: "category"; category: string }
  | { kind: "keyword"; keyword: string };

export const EMPTY_BINDING: SketchBinding = { kind: "payment", paymentId: null };

export const MIN_KEYWORD_LENGTH = 3;

// Mock bank categories an item could follow.
export const SKETCH_EXPENSE_CATEGORIES = [
  { id: "household", name: "Household" },
  { id: "health", name: "Health & care" },
  { id: "digital", name: "Digital" },
  { id: "home", name: "Home & tech" },
  { id: "finance", name: "Finance" },
  { id: "transport", name: "Transport" },
];

// Mock transactions in the last 30 days, per category id.
export const CATEGORY_ACTIVITY: Record<string, number> = {
  household: 14,
  health: 9,
  digital: 6,
  home: 11,
  finance: 5,
  transport: 8,
};

export function paymentsMatching(keyword: string): SketchPayment[] {
  const needle = keyword.trim().toLowerCase();
  return needle.length < MIN_KEYWORD_LENGTH ? [] : SKETCH_PAYMENTS.filter((p) => p.merchant.toLowerCase().includes(needle));
}

export function scheduleFromPayment(payment: SketchPayment): Partial<SketchDraft> {
  return { amount: String(payment.amount), intervalDays: payment.intervalDays, rangeMin: payment.rangeMin, rangeMax: payment.rangeMax };
}

// Past charges, as day offsets from today, laid out to end where the draft's schedule begins.
function paymentHistory(payment: SketchPayment, draft: SketchDraft): number[] {
  const anchor = diffDays(fromISO(draft.date), TODAY);
  const latest = KIND_COPY[draft.kind].shape === "cadence" ? anchor - payment.intervalDays : anchor;
  return Array.from({ length: payment.charges }, (_, k) => latest - k * payment.intervalDays);
}

export function bindingHistory(binding: SketchBinding, draft: SketchDraft): number[] {
  switch (binding.kind) {
    case "payment": {
      const payment = SKETCH_PAYMENTS.find((p) => p.id === binding.paymentId);
      return payment ? paymentHistory(payment, draft) : [];
    }
    case "category":
      return Array.from({ length: CATEGORY_ACTIVITY[binding.category] ?? 0 }, (_, i) => -1 - ((i * 11) % 30));
    case "keyword":
      return paymentsMatching(binding.keyword).flatMap((payment) => paymentHistory(payment, draft));
  }
}

export function isBindingComplete(binding: SketchBinding): boolean {
  switch (binding.kind) {
    case "payment":
      return binding.paymentId !== null;
    case "category":
      return binding.category !== "";
    case "keyword":
      return binding.keyword.trim().length >= MIN_KEYWORD_LENGTH;
  }
}
