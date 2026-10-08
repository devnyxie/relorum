import { Dumbbell, Home, ShieldCheck, Smartphone, Tv, Zap, type LucideIcon } from "lucide-react";
import { type ItemType, TODAY, addDays, toISO } from "@/lib/domain";
import { KIND_COPY, type SketchDraft, type SketchPayment, yearlyCost } from "./sketch-domain";

// What the person already tracks, for the graphs that show a new item against everything else.
export interface SketchBill {
  name: string;
  day: number;
  monthly: number;
  kind: ItemType;
  icon: LucideIcon;
}

export const SKETCH_BILLS: SketchBill[] = [
  { name: "Rent", day: 1, monthly: 1850, kind: "obligation", icon: Home },
  { name: "Netflix", day: 7, monthly: 55, kind: "subscription", icon: Tv },
  { name: "Electricity", day: 10, monthly: 131.44, kind: "obligation", icon: Zap },
  { name: "Gym", day: 15, monthly: 94.99, kind: "obligation", icon: Dumbbell },
  { name: "Phone", day: 21, monthly: 59, kind: "subscription", icon: Smartphone },
  { name: "Insurance", day: 26, monthly: 128.5, kind: "obligation", icon: ShieldCheck },
];

export const MONTHLY_TOTAL = SKETCH_BILLS.reduce((sum, b) => sum + b.monthly, 0);

export const NEAR_DAYS = 3;

export function monthlyCost(draft: SketchDraft): number | null {
  const yearly = yearlyCost(draft);
  return yearly == null ? null : yearly / 12;
}

// The next date falling on this day of the month, from today on.
export function nextDateOnDay(day: number): string {
  const inMonth = (offset: number) => {
    const last = new Date(TODAY.getFullYear(), TODAY.getMonth() + offset + 1, 0).getDate();
    return new Date(TODAY.getFullYear(), TODAY.getMonth() + offset, Math.min(day, last));
  };
  const thisMonth = inMonth(0);
  return toISO(thisMonth >= new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate()) ? thisMonth : inMonth(1));
}

export function billsNear(day: number): SketchBill[] {
  return SKETCH_BILLS.filter((b) => Math.abs(b.day - day) <= NEAR_DAYS);
}

export function isRangeKind(kind: ItemType): boolean {
  return KIND_COPY[kind].shape === "range";
}

// Mock price changes; any payment not listed kept one price.
const PRICE_STEPS: Record<string, { chargesAgo: number; from: number }[]> = {
  spotify: [{ chargesAgo: 5, from: 19.99 }],
  orange: [
    { chargesAgo: 11, from: 45 },
    { chargesAgo: 4, from: 49 },
  ],
  tauron: [{ chargesAgo: 3, from: 186.2 }],
};

export interface PricePoint {
  date: Date;
  amount: number;
}

// Oldest first: one point per past charge.
export function priceHistory(payment: SketchPayment): PricePoint[] {
  const steps = PRICE_STEPS[payment.id] ?? [];
  return Array.from({ length: payment.charges }, (_, i) => {
    const ago = payment.charges - 1 - i;
    const step = [...steps].sort((a, b) => b.chargesAgo - a.chargesAgo).find((s) => ago >= s.chargesAgo);
    return { date: addDays(TODAY, -(ago + 1) * payment.intervalDays), amount: step ? step.from : payment.amount };
  });
}
