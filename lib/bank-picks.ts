import type { ItemType } from "./domain";
import type { BankBill, BankPayee, BankPayment, BankReceipt, BankSource, Charge, ItemRef, RuleSource } from "./items-api";
import { learnedRange } from "./payee-text";

// What someone picked from the bank to start (or feed) an item: a bill, a
// payment that may not have a rhythm yet, every charge from a shop, or specific charges (one, or a repeated amount).
export type BankPick =
  | { kind: "bill"; payee: BankPayee; bill: BankBill }
  | { kind: "payment"; payee: BankPayee; payment: BankPayment }
  | { kind: "shop"; payee: BankPayee }
  | { kind: "charges"; payee: BankPayee; charges: BankReceipt[] };

// Everything the add flow reads from a pick, in one shape.
export interface PickFacts {
  key: string;
  name: string;
  amount: number;
  intervalDays: number | null;
  lastSeen: string;
  suggestedType: ItemType;
  chart: Charge[];
  // A whole shop costs its real spend, not one charge over a gap.
  monthlySpend?: number;
  source: BankSource;
}

// The account part of a payee's or rule's name ("Biedronka · Dad's
// Revolut"), only worth saying when the user has several accounts: the
// bank (by the user's name for it), else the account's own name; "all
// accounts" for a household shop.
export function accountScope(account: { name: string; bank: string } | null, severalAccounts: boolean): string | null {
  if (!severalAccounts) return null;
  if (!account) return "all accounts";
  return account.bank || account.name || null;
}

export const seriesKey = (seriesId: string) => `series:${seriesId}`;

export function pickKey(pick: BankPick): string {
  switch (pick.kind) {
    case "bill":
      return seriesKey(pick.bill.seriesId);
    case "payment":
      return seriesKey(pick.payment.seriesId);
    case "shop":
      return `shop:${pick.payee.key}`;
    case "charges":
      return `charges:${pick.charges.map((c) => c.transactionId).join(",")}`;
  }
}

// Everything a payee charges: a known shop, else whatever the bank files
// under its name.
export function wholePayee(payee: BankPayee): RuleSource {
  return payee.merchantId ? { merchantId: payee.merchantId, accountId: payee.account?.id } : { seriesId: payee.seriesId!, whole: true };
}

// Whether an item can follow everything from it.
export const canTakeAll = (payee: BankPayee): boolean => Boolean(payee.merchantId || payee.seriesId) && payee.followed.length === 0;

// The item already following some of these amounts from the payee, as the
// server would refuse them (payee/amounts.go Overlap).
export function followerOf(payee: BankPayee, lo: number, hi: number): ItemRef | null {
  return payee.followed.find((f) => f.amountMin == null || f.amountMax == null || (f.amountMin <= hi && lo <= f.amountMax))?.item ?? null;
}

// The same for charges picked one by one, which are followed with slack.
export function followerOfCharges(payee: BankPayee, amounts: number[]): ItemRef | null {
  const { lo, hi } = learnedRange(Math.min(...amounts), Math.max(...amounts));
  return followerOf(payee, lo, hi);
}

// Whether following the whole payee would do more than following the pick:
// it charges other prices too, or this one varies.
export function canWiden(pick: BankPick): boolean {
  if (pick.kind !== "bill" && pick.kind !== "payment") return false;
  const payment = pick.kind === "bill" ? pick.bill : pick.payment;
  return canTakeAll(pick.payee) && (payment.checksEach || pick.payee.chargeCount > payment.chargeCount);
}

function averageGap(charges: { date: string }[]): number | null {
  if (charges.length < 2) return null;
  const times = charges.map((c) => new Date(c.date).getTime()).sort((a, b) => a - b);
  return (times.at(-1)! - times[0]) / 86_400_000 / (charges.length - 1);
}

export function pickFacts(pick: BankPick): PickFacts {
  const key = pickKey(pick);
  const { payee } = pick;
  if (pick.kind === "bill" || pick.kind === "payment") {
    const payment = pick.kind === "bill" ? pick.bill : pick.payment;
    return {
      key,
      // A payment is picked by its own title, which the user may have set.
      name: pick.kind === "bill" ? payee.name : payment.name || payee.name,
      amount: payment.amount,
      intervalDays: payment.avgIntervalDays,
      lastSeen: payment.lastSeen,
      suggestedType: payment.suggestedType,
      chart: payment.charges,
      source: { seriesId: payment.seriesId },
    };
  }
  if (pick.kind === "shop") {
    const amounts = payee.charges.map((c) => c.amount);
    return {
      key,
      name: payee.name,
      amount: amounts.length ? amounts.reduce((a, b) => a + b, 0) / amounts.length : 0,
      intervalDays: averageGap(payee.charges),
      lastSeen: payee.lastSeen,
      suggestedType: payee.suggestedType,
      chart: payee.charges,
      monthlySpend: payee.monthlySpend,
      source: wholePayee(payee),
    };
  }
  const newest = [...pick.charges].sort((a, b) => b.date.localeCompare(a.date));
  return {
    key,
    name: payee.name,
    amount: newest[0].amount,
    intervalDays: averageGap(pick.charges),
    lastSeen: newest[0].date,
    suggestedType: payee.suggestedType,
    chart: [...newest].reverse().map(({ date, amount }) => ({ date, amount })),
    source: { transactionIds: pick.charges.map((c) => c.transactionId) },
  };
}
