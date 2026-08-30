const API_URL = process.env.NEXT_PUBLIC_API_URL;

export interface ASPSP {
  name: string;
  country: string;
  logo: string;
  bic?: string;
  beta?: boolean;
}

export interface BankAccount {
  id: string;
  iban: string;
  name: string;
  currency: string;
}

export interface BankConnection {
  id: string;
  aspsp_name: string;
  aspsp_country: string;
  status: string;
  valid_until: string | null;
  accounts: BankAccount[];
}

export interface BankTransaction {
  id: string;
  account_name: string;
  booking_date: string | null;
  amount: string;
  currency: string;
  credit_debit: string;
  counterparty_name: string;
  description: string;
  status: string | null;
  transaction_id: string | null;
  balance_after_amount: string | null;
  balance_after_currency: string | null;
  debtor_iban: string | null;
  creditor_iban: string | null;
}

function apiUrl(path: string): string {
  if (!API_URL) throw new Error("NEXT_PUBLIC_API_URL is not configured");
  return `${API_URL}${path}`;
}

export async function listASPSPs(country: string): Promise<ASPSP[]> {
  const res = await fetch(apiUrl(`/bank/aspsps?country=${encodeURIComponent(country)}`));
  if (!res.ok) throw new Error("failed to list banks");
  return res.json();
}

export async function connectBank(
  aspspName: string,
  aspspCountry: string,
): Promise<{ url: string }> {
  const res = await fetch(apiUrl("/bank/connect"), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ aspsp_name: aspspName, aspsp_country: aspspCountry }),
  });
  if (!res.ok) throw new Error("failed to start bank connection");
  return res.json();
}

export async function getBankStatus(): Promise<{ connections: BankConnection[] }> {
  const res = await fetch(apiUrl("/bank/status"), { credentials: "include" });
  if (!res.ok) throw new Error("failed to load bank status");
  return res.json();
}

export async function syncBank(): Promise<{ new_transactions: number }> {
  const res = await fetch(apiUrl("/bank/sync"), {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) {
    // 429/502 bodies carry a user-facing `message` (see server/bank.go) -
    // surface it instead of a generic failure so a bank-side rate limit
    // (which retrying won't fix) reads differently from a transient error.
    const body = await res.json().catch(() => null);
    throw new Error(body?.message || "failed to sync bank transactions");
  }
  return res.json();
}

export async function getBankTransactions(): Promise<BankTransaction[]> {
  const res = await fetch(apiUrl("/bank/transactions"), { credentials: "include" });
  if (!res.ok) throw new Error("failed to load transactions");
  return res.json();
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Downloads whatever transactions are already loaded on the page - no
// network request at all, to Enable Banking or even our own API. The data
// is already sitting in the browser (it's what renders the table), so
// there's no reason exporting it should ever touch a rate-limited bank API.
export function downloadTransactions(transactions: BankTransaction[]): void {
  const blob = new Blob([JSON.stringify(transactions, null, 2)], {
    type: "application/json",
  });
  saveBlob(blob, "jinseiloop-transactions.json");
}

export type DebugResponseKind = "session" | "transactions";

// Dev aid, for now: saves the exact last raw JSON Enable Banking sent for
// a given call to a local file, so it can be inspected directly instead of
// guessing its shape (see server/debug.go). Unlike downloadTransactions
// above, this is deliberately about the bank's wire format, not your data -
// use downloadTransactions for that.
export async function downloadDebugResponse(kind: DebugResponseKind): Promise<void> {
  const res = await fetch(apiUrl(`/bank/debug/${kind}`), { credentials: "include" });
  if (!res.ok) throw new Error("no captured response for this yet");
  saveBlob(await res.blob(), `enable-banking-${kind}.json`);
}

export interface ExpenseTransaction extends BankTransaction {
  category: string | null;
  clean_merchant_name: string | null;
}

export interface CategoryAmount {
  category: string;
  amount: string;
}

export interface MonthlyTrendPoint {
  month: string; // "YYYY-MM"
  by_category: CategoryAmount[];
}

export interface ExpensesSummary {
  this_month_spend: string;
  free_money_approx: string;
  currency: string;
  transaction_count: number;
  by_category: CategoryAmount[];
  monthly_trend: MonthlyTrendPoint[];
}

export interface ExpensesPage {
  transactions: ExpenseTransaction[];
  next_cursor: string | null;
}

export async function getExpensesSummary(): Promise<ExpensesSummary> {
  const res = await fetch(apiUrl("/bank/expenses/summary"), { credentials: "include" });
  if (!res.ok) throw new Error("failed to load expenses summary");
  return res.json();
}

export async function getExpensesPage(cursor?: string): Promise<ExpensesPage> {
  const path = cursor ? `/bank/expenses?cursor=${encodeURIComponent(cursor)}` : "/bank/expenses";
  const res = await fetch(apiUrl(path), { credentials: "include" });
  if (!res.ok) throw new Error("failed to load expenses");
  return res.json();
}

export async function recategorizeExpenses(): Promise<{ recategorized: number }> {
  const res = await fetch(apiUrl("/bank/expenses/recategorize"), {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) throw new Error("failed to recategorize");
  return res.json();
}
