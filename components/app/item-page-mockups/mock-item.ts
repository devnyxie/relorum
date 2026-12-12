"use client";

import { useEffect, useState } from "react";
import { type ItemType, formatPrice, fromISO, diffDays, shortDate, toISO } from "@/lib/domain";

// Throwaway data for the item page mockups (Settings > Admin). Nothing here
// talks to the API; every concept renders the same samples so they can be
// compared like for like.

export type MockPayment = { id: string; date: string; amount: number; fromBank: boolean; note?: string };

export type MockStatus = { kind: "active" } | { kind: "ending"; endsOn: string } | { kind: "ended"; endedOn: string };

export type MockItem = {
  name: string;
  type: ItemType;
  iconKey?: string;
  currency: string;
  price: number;
  intervalDays: number;
  nextDue: string | null;
  startedOn: string;
  estimated: boolean;
  status: MockStatus;
  source: { kind: "manual" } | { kind: "bank"; account: string; merchant: string };
  tags: string[];
  notes: string;
  // Newest first.
  payments: MockPayment[];
};

const DAY = 86_400_000;
export const daysFromToday = (n: number) => toISO(new Date(Date.now() + n * DAY));
export const daysUntil = (iso: string) => diffDays(fromISO(iso), fromISO(toISO(new Date())));

function monthlyPayments(count: number, lastDaysAgo: number, amount: number, fromBank: boolean): MockPayment[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i}`,
    date: daysFromToday(-lastDaysAgo - i * 30),
    amount,
    fromBank,
  }));
}

export const SAMPLES: { id: string; label: string; item: MockItem }[] = [
  {
    id: "monthly",
    label: "Monthly, overdue",
    item: {
      name: "Streamly",
      type: "subscription",
      currency: "PLN",
      price: 49.99,
      intervalDays: 30,
      nextDue: daysFromToday(-11),
      startedOn: daysFromToday(-221),
      estimated: false,
      status: { kind: "active" },
      source: { kind: "manual" },
      tags: ["Entertainment"],
      notes: "",
      payments: [
        ...monthlyPayments(4, 41, 49.99, false),
        ...monthlyPayments(3, 161, 43.99, false).map((p) => ({ ...p, id: `o${p.id}` })),
      ],
    },
  },
  {
    id: "yearly",
    label: "Yearly, from bank",
    item: {
      name: "Cloud storage",
      type: "subscription",
      iconKey: "lucide:cloud",
      currency: "PLN",
      price: 99,
      intervalDays: 365,
      nextDue: daysFromToday(131),
      startedOn: daysFromToday(-965),
      estimated: false,
      status: { kind: "active" },
      source: { kind: "bank", account: "Erste ••4821", merchant: "CLOUDBOX.COM" },
      tags: [],
      notes: "Family plan, 2 TB. Shared with Ola.",
      payments: [
        { id: "y1", date: daysFromToday(-234), amount: 99, fromBank: true },
        { id: "y2", date: daysFromToday(-599), amount: 89, fromBank: true },
      ],
    },
  },
  {
    id: "new",
    label: "Just added, no history",
    item: {
      name: "Gym pass",
      type: "subscription",
      iconKey: "lucide:dumbbell",
      currency: "PLN",
      price: 139,
      intervalDays: 30,
      nextDue: daysFromToday(7),
      startedOn: daysFromToday(0),
      estimated: true,
      status: { kind: "active" },
      source: { kind: "manual" },
      tags: [],
      notes: "",
      payments: [],
    },
  },
  {
    id: "ending",
    label: "Cancelled, still paid",
    item: {
      name: "Music Plus",
      type: "subscription",
      iconKey: "lucide:music",
      currency: "PLN",
      price: 23.99,
      intervalDays: 30,
      nextDue: null,
      startedOn: daysFromToday(-410),
      estimated: false,
      status: { kind: "ending", endsOn: daysFromToday(19) },
      source: { kind: "bank", account: "Erste ••4821", merchant: "MUSICPLUS*SUB" },
      tags: ["Entertainment"],
      notes: "",
      payments: monthlyPayments(12, 11, 23.99, true),
    },
  },
];

// The price reads as "amount / unit"; `per` is the same money on the
// other scale (a year for short cycles, a month for long ones).
// An interval is a count of one unit: "every 2 weeks", "every 3 months".
export const INTERVAL_UNITS = [
  { days: 365, short: "yr", one: "year", word: "Yearly", perYear: 1 },
  { days: 30, short: "mo", one: "month", word: "Monthly", perYear: 12 },
  { days: 7, short: "wk", one: "week", word: "Weekly", perYear: 52 },
  { days: 1, short: "day", one: "day", word: "Daily", perYear: 365 },
] as const;

export type IntervalUnit = (typeof INTERVAL_UNITS)[number];

export function splitInterval(days: number): { count: number; unit: IntervalUnit } {
  const unit = INTERVAL_UNITS.find((u) => days % u.days === 0) ?? INTERVAL_UNITS[3];
  return { count: days / unit.days, unit };
}

// The price reads as "amount / unit"; `per` is the same money on the
// other scale (a year for cycles under a year, a month for longer ones).
export type Cadence = { unit: string; word: string; every: string; per: { amount: number; unit: string } | null };

export function cadenceOf(item: Pick<MockItem, "intervalDays" | "price">): Cadence {
  const { count, unit } = splitInterval(item.intervalDays);
  const single = count === 1;
  const perYear = (item.price * unit.perYear) / count;
  return {
    unit: single ? unit.short : `${count} ${unit.short}`,
    word: single ? unit.word : `Every ${count} ${unit.one}s`,
    every: single ? unit.one : `${count} ${unit.one}s`,
    per: item.intervalDays < 365 ? { amount: perYear, unit: "yr" } : { amount: perYear / 12, unit: "mo" },
  };
}

export const CADENCE_OPTIONS = [
  { days: 7, label: "Weekly" },
  { days: 30, label: "Monthly" },
  { days: 90, label: "Every 3 months" },
  { days: 180, label: "Every 6 months" },
  { days: 365, label: "Yearly" },
];

export const money = (amount: number, currency: string) => formatPrice(amount, currency);

export function paidTotal(item: MockItem) {
  return item.payments.reduce((sum, p) => sum + p.amount, 0);
}

export const isCancelled = (item: MockItem) => item.status.kind !== "active";

// One line of status, in the tone it deserves. Only "overdue" is alarming.
export function statusOf(item: MockItem): { tone: "overdue" | "soon" | "calm" | "ending" | "ended"; text: string } {
  if (item.status.kind === "ending") return { tone: "ending", text: `Ends in ${daysUntil(item.status.endsOn)} days` };
  if (item.status.kind === "ended") return { tone: "ended", text: "Ended" };
  if (!item.nextDue) return { tone: "calm", text: "No date yet" };
  const days = daysUntil(item.nextDue);
  if (days < 0) return { tone: "overdue", text: `${-days} days overdue` };
  if (days === 0) return { tone: "soon", text: "Renews today" };
  if (days <= 7) return { tone: "soon", text: `Renews in ${days} days` };
  return { tone: "calm", text: `Renews in ${days} days` };
}

// Local edits so the mockups react (log a payment, cancel, change cadence).
export function useMockItem(sample: MockItem) {
  const [item, setItem] = useState(sample);
  useEffect(() => setItem(sample), [sample]);

  return {
    item,
    logPayment() {
      setItem((it) => {
        const date = toISO(new Date());
        const next = daysFromToday(it.intervalDays);
        return {
          ...it,
          nextDue: next,
          estimated: false,
          payments: [{ id: `n${it.payments.length}-${Date.now()}`, date, amount: it.price, fromBank: false }, ...it.payments],
        };
      });
    },
    setInterval(intervalDays: number) {
      setItem((it) => ({ ...it, intervalDays }));
    },
    setNotes(notes: string) {
      setItem((it) => ({ ...it, notes }));
    },
    cancel() {
      setItem((it) => ({ ...it, nextDue: null, status: { kind: "ending", endsOn: it.nextDue ?? daysFromToday(0) } }));
    },
    resume() {
      setItem((it) => ({
        ...it,
        status: { kind: "active" },
        nextDue: it.status.kind === "ending" ? it.status.endsOn : daysFromToday(it.intervalDays),
      }));
    },
  };
}

export type MockApi = ReturnType<typeof useMockItem>;

export function paidThisYear(item: MockItem) {
  const year = new Date().getFullYear();
  return item.payments.filter((p) => fromISO(p.date).getFullYear() === year).reduce((s, p) => s + p.amount, 0);
}

// The newest price change, if the amount ever moved.
export function latestPriceChange(item: MockItem) {
  for (let i = 0; i < item.payments.length - 1; i++) {
    const [now, before] = [item.payments[i], item.payments[i + 1]];
    if (now.amount !== before.amount) return { date: now.date, from: before.amount, to: now.amount };
  }
  return null;
}

// "Mar 14", plus the year when it isn't this one.
export function dateLabel(iso: string) {
  const year = fromISO(iso).getFullYear();
  return year === new Date().getFullYear() ? shortDate(iso) : `${shortDate(iso)}, ${year}`;
}

export function yearlyCost(item: Pick<MockItem, "intervalDays" | "price">) {
  const { count, unit } = splitInterval(item.intervalDays);
  return (item.price * unit.perYear) / count;
}

// Stands in for the user's monthly total of subscriptions and bills, which
// the real page has from the items list.
export const RECURRING_MONTHLY_TOTAL = 412.3;
