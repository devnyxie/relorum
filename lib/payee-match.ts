import type { Item } from "./domain";
import type { BankPayee, BankPayment, BankReceipt, ItemRef } from "./items-api";
import { normalizeForSearch } from "./utils";

// How the bank's payees relate to the item being linked: which look like
// it, which a search finds, and what's already on it.

type MatchItem = Pick<Item, "id" | "name" | "price" | "currency" | "avgIntervalDays" | "history">;

const MAX_MATCHES = 3;
// A word in common is worth as much as the same price; either alone makes a
// match, the rhythm only tips one over.
const NAME = 3;
const SAME_PRICE = 3;
const NEAR_PRICE = 1;
const RHYTHM = 1;
const MATCH = 3;

const words = (s: string) =>
  normalizeForSearch(s)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3);

const close = (a: number, b: number, share: number) => Math.abs(a - b) <= Math.max(0.01, b * share);

const amountsOf = (payee: BankPayee) => [...payee.bills.map((b) => b.amount), ...payee.amounts.map((a) => a.amount)];

// The amounts that say what a payee charges for something: its bills, and
// outside a shop, amounts paid more than once. One basket at a shop that
// happened to cost the same says nothing.
const steadyAmounts = (payee: BankPayee) => [
  ...payee.bills.map((b) => b.amount),
  ...(payee.kind === "shop" ? [] : payee.amounts.filter((a) => a.charges.length > 1).map((a) => a.amount)),
];

// Who holds each part: a followed bill, a bill whose charges were linked by
// hand, or a group of charges.
const holders = (payee: BankPayee): (ItemRef | null)[] => [
  ...payee.bills.map((b) => b.item ?? b.chargesOn),
  ...payee.amounts.map((a) => a.item),
];

// Everything in the payee is already on this item.
export function linkedHere(payee: BankPayee, itemId: string): boolean {
  const all = holders(payee);
  return all.length > 0 && all.every((h) => h?.id === itemId);
}

export function matchScore(item: MatchItem, payee: BankPayee): number {
  let score = 0;
  const theirs = [payee.name, ...payee.bills.map((b) => b.name)].flatMap(words);
  for (const w of new Set(words(item.name))) {
    if (theirs.some((t) => t.startsWith(w) || w.startsWith(t))) score += NAME;
  }
  const price = item.price ?? item.history.find((e) => e.price != null)?.price;
  if (price && payee.currency === item.currency) {
    const amounts = steadyAmounts(payee);
    if (amounts.some((a) => close(a, price, 0.02))) score += SAME_PRICE;
    else if (amounts.some((a) => close(a, price, 0.15))) score += NEAR_PRICE;
  }
  if (item.avgIntervalDays > 0 && payee.bills.some((b) => close(b.avgIntervalDays, item.avgIntervalDays, 0.2))) score += RHYTHM;
  return score;
}

// The payees that look most like the item, best first; none already
// wholly on it.
export function bestMatches(item: MatchItem, payees: BankPayee[]): BankPayee[] {
  return payees
    .filter((p) => !linkedHere(p, item.id))
    .map((payee) => ({ payee, score: matchScore(item, payee) }))
    .filter((m) => m.score >= MATCH)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_MATCHES)
    .map((m) => m.payee);
}

const AMOUNT_QUERY = /^\d+([.,]\d{0,2})?$/;

// Text contains the query; a number also finds the amounts it starts ("30"
// finds 30.00 and 30.50).
function searcher(query: string): (texts: (string | undefined)[], amounts: number[]) => boolean {
  const q = query.trim();
  const needle = normalizeForSearch(q);
  const amount = AMOUNT_QUERY.test(q) ? q.replace(",", ".") : null;
  return (texts, amounts) =>
    texts.some((t) => normalizeForSearch(t ?? "").includes(needle)) ||
    (amount !== null && amounts.some((a) => a.toFixed(2).startsWith(amount)));
}

// By name, bank, or what its payments are titled.
export function searchPayees(payees: BankPayee[], query: string): BankPayee[] {
  const found = searcher(query);
  return payees.filter((p) => found([p.name, p.account?.bank, ...[...p.bills, ...p.payments].map((b) => b.name)], amountsOf(p)));
}

export interface PayeePayment {
  payee: BankPayee;
  payment: BankPayment;
}

// Every free payment across the payees, the latest charged first.
export function latestPayments(payees: BankPayee[]): PayeePayment[] {
  return payees
    .flatMap((payee) => payee.payments.map((payment) => ({ payee, payment })))
    .sort((a, b) => b.payment.lastSeen.localeCompare(a.payment.lastSeen));
}

export function searchPayments(payments: PayeePayment[], query: string): PayeePayment[] {
  const found = searcher(query);
  return payments.filter(({ payee, payment }) => found([payment.name, payee.name, payee.account?.bank], [payment.amount]));
}

export interface PayeeCharge extends BankReceipt {
  item: ItemRef | null;
}

// The payee's charges that aren't part of a bill, one by one, newest first.
export function looseCharges(payee: BankPayee): PayeeCharge[] {
  return payee.amounts
    .flatMap((a) => a.charges.map((c) => ({ ...c, item: a.item })))
    .sort((a, b) => b.date.localeCompare(a.date));
}
