// The bank-transaction category taxonomy and its display colors - shared
// by every surface that lists, filters, or edits a transaction's category
// (the expenses table, its filter bar, payment-series suggestions, the
// add-item modal). Lives here rather than on any one of those components
// so none of them has to import it from another - components/app files
// importing from each other for shared constants is how
// transactions-filter-bar.tsx and expenses-app.tsx ended up circularly
// importing each other (a "Cannot access before initialization" crash),
// which is what prompted this extraction.

// Fixed 14-hue categorical order, matching the CSS custom properties in
// app/globals.css - keep this list and its order in sync with those.
// "Health" and "Services" are deliberately separate categories - Health
// covers drugstore/pharmacy/skincare-type merchants (e.g. Rossman), while
// Services covers non-health service merchants (e.g. Zeccer printing).
// "Debt & Loans" (a fixed recurring obligation, not discretionary spend)
// gets its own hue for the same reason. "Transfer" (a real transfer to a
// person or account - e.g. "transfer to my mother" - not an unidentified
// purchase) also gets its own hue: conflating it with "Other" hid exactly
// the distinction that makes it meaningful. So does "Cash" (ATM
// withdrawals and deposits: money moved to or from cash, not a purchase). "Uncategorized" and "Other"
// deliberately have no slot in the fixed hue order (fold-in buckets, not
// primary categories) and render muted instead - but each still needs its
// OWN key (see CATEGORY_KEYS below), distinct from the other, since both
// can appear side by side in the same month and sharing one key would
// silently merge their amounts in the stacked trend chart.
export const CATEGORY_ORDER = [
  "Groceries",
  "Dining",
  "Transport",
  "Shopping",
  "Bills",
  "Subscriptions",
  "Gifts & Donations",
  "Income",
  "Services",
  "Health",
  "Entertainment",
  "Debt & Loans",
  "Transfer",
  "Cash",
] as const;

// Superset of CATEGORY_ORDER for the manual edit dropdown - CATEGORY_ORDER
// deliberately excludes "Other" from the chart breakdown's fixed hues, but
// a user should still be able to manually tag a transaction as one. Keep
// in sync with merchants.AllowedEditCategories in
// server/merchants/patterns.go.
export const EDITABLE_CATEGORIES = [...CATEGORY_ORDER, "Other"] as const;

// Safe identifier keys for Recharts/CSS custom property use - ChartContainer
// generates `--color-${key}` directly from these, and "Gifts & Donations"
// isn't a legal CSS custom property name.
const CATEGORY_KEYS: Record<string, string> = {
  Groceries: "groceries",
  Dining: "dining",
  Transport: "transport",
  Shopping: "shopping",
  Bills: "bills",
  Subscriptions: "subscriptions",
  "Gifts & Donations": "gifts",
  Income: "income",
  Services: "services",
  Health: "health",
  Entertainment: "entertainment",
  "Debt & Loans": "debt",
  Transfer: "transfer",
  Cash: "cash",
  Other: "other",
};

const CATEGORY_COLORS: Record<string, string> = {
  groceries: "var(--expense-groceries)",
  dining: "var(--expense-dining)",
  transport: "var(--expense-transport)",
  shopping: "var(--expense-shopping)",
  bills: "var(--expense-bills)",
  subscriptions: "var(--expense-subscriptions)",
  gifts: "var(--expense-gifts)",
  income: "var(--expense-income)",
  services: "var(--expense-services)",
  health: "var(--expense-health)",
  entertainment: "var(--expense-entertainment)",
  debt: "var(--expense-debt)",
  transfer: "var(--expense-transfer)",
  cash: "var(--expense-cash)",
};

export const UNCATEGORIZED_COLOR = "var(--muted-foreground)";

export function categoryKey(category: string): string {
  return CATEGORY_KEYS[category] ?? "uncategorized";
}

export function categoryColor(category: string): string {
  return CATEGORY_COLORS[categoryKey(category)] ?? UNCATEGORIZED_COLOR;
}
