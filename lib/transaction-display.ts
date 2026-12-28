import type { ExpenseTransaction } from "./bank-api";
import { formatPrice } from "./domain";

// The name as shown in the list - and the edit field's starting value, so
// editing starts from what the user sees rather than raw counterparty text.
// A transaction owned by a tracked item shows the item's name first: that's
// the name the user curated, and UpdateTransaction treats it as canonical.
export function displayName(
  tx: Pick<ExpenseTransaction, "clean_merchant_name" | "counterparty_name" | "description" | "tracked_item_name">,
): string {
  return tx.tracked_item_name || tx.clean_merchant_name || tx.counterparty_name || tx.description || "";
}

// Whoever covers a purchase may round it: 688.99 back for 689.00.
const ROUNDING_CENTS = 5;

// Nothing of it counts any more, give or take rounding: a purchase paid back
// in full, or money in that all went to paying purchases back.
export function fullyRefunded(tx: Pick<ExpenseTransaction, "amount" | "refunded_amount">): boolean {
  if (tx.refunded_amount === null) return false;
  const leftCents = Math.round((parseFloat(tx.amount) - parseFloat(tx.refunded_amount)) * 100);
  return leftCents <= ROUNDING_CENTS;
}

export function refundLabel(tx: Pick<ExpenseTransaction, "credit_debit" | "currency" | "refunded_amount">): string | null {
  if (tx.refunded_amount === null) return null;
  const amount = formatPrice(parseFloat(tx.refunded_amount), tx.currency);
  return tx.credit_debit === "DBIT" ? `${amount} paid back` : `${amount} pays back a purchase`;
}
