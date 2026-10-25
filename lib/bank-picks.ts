import type { ItemType } from "./domain";
import type { BankBill, BankPayee, BankReceipt, BankSource, Charge } from "./items-api";

// What someone picked from the bank to start (or feed) an item: a bill,
// every charge from a shop, or specific charges (one, or a repeated amount).
export type BankPick =
  | { kind: "bill"; payee: BankPayee; bill: BankBill }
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

export const pickKey = (pick: BankPick): string =>
  pick.kind === "bill"
    ? `bill:${pick.bill.seriesId}`
    : pick.kind === "shop"
      ? `shop:${pick.payee.key}`
      : `charges:${pick.charges.map((c) => c.transactionId).join(",")}`;

function averageGap(charges: { date: string }[]): number | null {
  if (charges.length < 2) return null;
  const times = charges.map((c) => new Date(c.date).getTime()).sort((a, b) => a - b);
  return (times.at(-1)! - times[0]) / 86_400_000 / (charges.length - 1);
}

export function pickFacts(pick: BankPick): PickFacts {
  const key = pickKey(pick);
  const { payee } = pick;
  if (pick.kind === "bill") {
    const { bill } = pick;
    return {
      key,
      name: payee.name,
      amount: bill.amount,
      intervalDays: bill.avgIntervalDays,
      lastSeen: bill.lastSeen,
      suggestedType: bill.suggestedType,
      chart: bill.charges,
      source: { seriesId: bill.seriesId },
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
      source: { merchantId: payee.merchantId!, accountId: payee.account?.id },
    };
  }
  const newest = [...pick.charges].sort((a, b) => b.date.localeCompare(a.date));
  return {
    key,
    name: payee.name,
    amount: newest[0].amount,
    intervalDays: averageGap(pick.charges),
    lastSeen: newest[0].date,
    // The same amount again and again is something bought regularly.
    suggestedType: pick.charges.length > 1 || payee.kind === "shop" ? payee.suggestedType : "durable",
    chart: [...newest].reverse().map(({ date, amount }) => ({ date, amount })),
    source: { transactionIds: pick.charges.map((c) => c.transactionId) },
  };
}
