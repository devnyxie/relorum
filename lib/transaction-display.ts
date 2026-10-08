import type { ExpenseTransaction } from "./bank-api";

// The name as shown in the list - and the edit field's starting value, so
// editing starts from what the user sees rather than raw counterparty text.
// A transaction owned by a tracked item shows the item's name first: that's
// the name the user curated, and UpdateTransaction treats it as canonical.
export function displayName(
  tx: Pick<ExpenseTransaction, "clean_merchant_name" | "counterparty_name" | "description" | "tracked_item_name">,
): string {
  return tx.tracked_item_name || tx.clean_merchant_name || tx.counterparty_name || tx.description || "";
}

// Raw bank text (no clean_merchant_name resolved) can run to 100+
// characters; cap what's rendered and keep the full string in a tooltip.
const MAX_DISPLAY_NAME_LENGTH = 60;

export function truncateDisplayName(name: string): string {
  if (name.length <= MAX_DISPLAY_NAME_LENGTH) return name;
  return `${name.slice(0, MAX_DISPLAY_NAME_LENGTH - 1).trimEnd()}…`;
}
