// The bank-transaction category taxonomy and its display colors - shared
// by every surface that lists, filters, or edits a transaction's category
// (the expenses table, its filter bar, payment-series suggestions, the
// add-item modal). Lives here rather than on any one of those components
// so none of them has to import it from another - components/app files
// importing from each other for shared constants is how
// transactions-filter-bar.tsx and expenses-app.tsx ended up circularly
// importing each other (a "Cannot access before initialization" crash),
// which is what prompted this extraction.

// Fixed 9-hue categorical order, matching the CSS custom properties in
// app/globals.css - keep this list and its order in sync with those.
// "Health" and "Services" are deliberately separate categories - Health
// covers drugstore/pharmacy/skincare-type merchants (e.g. Rossman), while
// Services covers non-health service merchants (e.g. Zeccer printing).
// "Uncategorized" and "Transfer" deliberately have no slot (fold-in/
// excluded buckets, not real categories) and render muted instead.
export const CATEGORY_ORDER = [
  "Groceries",
  "Dining",
  "Transport",
  "Shopping",
  "Bills & Subscriptions",
  "Income",
  "Services",
  "Health",
  "Entertainment",
] as const;

// Superset of CATEGORY_ORDER for the manual edit dropdown - CATEGORY_ORDER
// deliberately excludes "Transfer" from the chart breakdown, but a user
// should still be able to manually tag a transaction as one. Keep in sync
// with merchants.AllowedEditCategories in server/merchants/patterns.go.
export const EDITABLE_CATEGORIES = [...CATEGORY_ORDER, "Transfer"] as const;

// Safe identifier keys for Recharts/CSS custom property use - ChartContainer
// generates `--color-${key}` directly from these, and "Bills & Subscriptions"
// isn't a legal CSS custom property name.
const CATEGORY_KEYS: Record<string, string> = {
  Groceries: "groceries",
  Dining: "dining",
  Transport: "transport",
  Shopping: "shopping",
  "Bills & Subscriptions": "bills",
  Income: "income",
  Services: "services",
  Health: "health",
  Entertainment: "entertainment",
};

const CATEGORY_COLORS: Record<string, string> = {
  groceries: "var(--expense-groceries)",
  dining: "var(--expense-dining)",
  transport: "var(--expense-transport)",
  shopping: "var(--expense-shopping)",
  bills: "var(--expense-bills)",
  income: "var(--expense-income)",
  services: "var(--expense-services)",
  health: "var(--expense-health)",
  entertainment: "var(--expense-entertainment)",
};

export const UNCATEGORIZED_COLOR = "var(--muted-foreground)";

export function categoryKey(category: string): string {
  return CATEGORY_KEYS[category] ?? "uncategorized";
}

export function categoryColor(category: string): string {
  return CATEGORY_COLORS[categoryKey(category)] ?? UNCATEGORIZED_COLOR;
}
