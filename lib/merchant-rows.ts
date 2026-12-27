import type { ExpenseMonthMerchants } from "./bank-api";
import { categoryKey } from "./expense-categories";

export interface MerchantRow {
  // null for the ones folded together, or money nothing names.
  merchant: string | null;
  label: string;
  amount: number;
  // 0 when it isn't transactions, like cash spent but not logged.
  payments: number;
  folded: boolean;
}

// By month ("YYYY-MM"), then category key; biggest first.
export type MerchantRows = Record<string, Record<string, MerchantRow[]>>;

const LEADERS = 5;
export const MOST_MERCHANT_ROWS = LEADERS + 1;

const sumOf = (rows: MerchantRow[], of: "amount" | "payments") => rows.reduce((sum, row) => sum + row[of], 0);

// The biggest five and the rest as one, so there's never a "1 other".
function fold(rows: MerchantRow[]): MerchantRow[] {
  if (rows.length <= MOST_MERCHANT_ROWS) return rows;
  const rest = rows.slice(LEADERS);
  return [...rows.slice(0, LEADERS), { merchant: null, label: `${rest.length} others`, amount: sumOf(rest, "amount"), payments: sumOf(rest, "payments"), folded: true }];
}

const unnamed = (category: string) => (category === "cash" ? "Not logged" : "No name");

export function merchantRows(months: ExpenseMonthMerchants[]): MerchantRows {
  return Object.fromEntries(
    months.map(({ month, by_category }) => [
      month,
      Object.fromEntries(
        by_category.map(({ category, merchants }) => {
          const key = categoryKey(category);
          const rows = merchants.map(({ name, amount, payments }) => ({ merchant: name || null, label: name || unnamed(key), amount: parseFloat(amount), payments, folded: false }));
          return [key, fold(rows)];
        }),
      ),
    ]),
  );
}
