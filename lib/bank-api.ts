import { filtersToSearchParams, type ExpensesFilterState } from "@/lib/expenses-filters";
import { apiUrl } from "@/lib/api-config";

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
  // The user's own name for it ("Dad's Revolut"); null shows the bank's.
  name: string | null;
  aspsp_country: string;
  status: string;
  valid_until: string | null;
  accounts: BankAccount[];
  // This bank's own sync - each bank syncs separately.
  sync: BankSyncStatus;
}

export type BankSyncFailure = "rate_limited" | "bank_unreachable" | "internal";

export interface BankSyncRun {
  id: string;
  // null only on runs from before per-bank sync (they covered every bank).
  connection_id: string | null;
  // Nobody asked for scheduled and app_open runs, so they finish quietly.
  trigger: "connect" | "manual" | "app_open" | "scheduled";
  status: "running" | "succeeded" | "failed";
  failure: BankSyncFailure | null;
  new_transactions: number;
  recategorized: number;
  started_at: string;
  finished_at: string | null;
}

export interface BankSyncStatus {
  // null = a sync can be started right now.
  next_sync_at: string | null;
  // The latest run - a running one is followed until it ends.
  run: BankSyncRun | null;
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

export async function listASPSPs(country?: string): Promise<ASPSP[]> {
  const path = country
    ? `/bank/aspsps?country=${encodeURIComponent(country)}`
    : "/bank/aspsps";
  const res = await fetch(apiUrl(path));
  if (!res.ok) throw new Error("failed to list banks");
  return res.json();
}

// returnTo is the app page the bank's consent screen sends the browser back
// to (with ?bank=<result>); Settings when omitted.
export async function connectBank(
  aspspName: string,
  aspspCountry: string,
  returnTo?: string,
): Promise<{ url: string }> {
  const res = await fetch(apiUrl("/bank/connect"), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ aspsp_name: aspspName, aspsp_country: aspspCountry, return_to: returnTo }),
  });
  if (!res.ok) throw new Error("failed to start bank connection");
  return res.json();
}

export async function getBankStatus(): Promise<{
  connections: BankConnection[];
  sync: BankSyncStatus;
}> {
  const res = await fetch(apiUrl("/bank/status"), { credentials: "include" });
  if (!res.ok) throw new Error("failed to load bank status");
  return res.json();
}

export async function disconnectBank(connectionId: string): Promise<void> {
  const res = await fetch(apiUrl(`/bank/connections/${encodeURIComponent(connectionId)}`), {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) throw new Error("failed to disconnect bank");
}

// What the app calls a bank: the user's name for it, else the bank's own.
export const bankLabel = (connection: BankConnection): string => connection.name ?? connection.aspsp_name;

// Gives a bank the user's own name; an empty name goes back to the bank's.
export async function renameBank(connectionId: string, name: string): Promise<void> {
  const res = await fetch(apiUrl(`/bank/connections/${encodeURIComponent(connectionId)}`), {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new Error("Couldn't rename the bank");
}

// Starts a sync, or joins the one already running (e.g. the connect
// callback's first sync).
async function postSync<T>(path: string): Promise<T> {
  const res = await fetch(apiUrl(path), { method: "POST", credentials: "include" });
  if (!res.ok) {
    // 404/429 bodies carry a user-facing `message` (see server/bank/sync_runs.go).
    const body = await res.json().catch(() => null);
    throw new Error(body?.message || "failed to start bank sync");
  }
  return res.json();
}

// Starts every bank that may sync now. "app_open" asks only for stale
// banks; the server decides what's stale.
export function startBankSync(reason?: "app_open"): Promise<BankSyncRun[]> {
  return postSync(reason ? `/bank/sync?reason=${reason}` : "/bank/sync");
}

export function startBankConnectionSync(connectionId: string): Promise<BankSyncRun> {
  return postSync(`/bank/connections/${encodeURIComponent(connectionId)}/sync`);
}

export async function getBankSyncRun(id: string): Promise<BankSyncRun> {
  const res = await fetch(apiUrl(`/bank/sync/${encodeURIComponent(id)}`), { credentials: "include" });
  if (!res.ok) throw new Error("failed to load bank sync");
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
  saveBlob(blob, "relorum-transactions.json");
}

export type LabelSource = "auto" | "rule" | "manual";

export interface ExpenseTransaction extends BankTransaction {
  account_id: string;
  // "" for a manual account's.
  bank_name: string;
  // Logged by hand on a manual account: edited and deleted in full.
  manual: boolean;
  category: string | null;
  clean_merchant_name: string | null;
  // Where each half of its label came from: the categorizer, a label rule,
  // or the user.
  category_source: LabelSource;
  title_source: LabelSource;
  // The rule that labelled it, if one did.
  label_rule_id: string | null;
  reported: boolean;
  // Non-null when that series backs a real tracked item (e.g. "Rent") - the
  // item's name is canonical then, so the edit modal points at the item
  // instead of offering its own title field.
  tracked_item_id: string | null;
  tracked_item_name: string | null;
  note: string | null;
  // How much of a purchase was paid back, or how much of money in went to
  // paying purchases back; null when no refund links it.
  refunded_amount: string | null;
}

export interface CategoryAmount {
  category: string;
  amount: string;
}

export interface MonthlyTrendPoint {
  month: string; // "YYYY-MM"
  by_category: CategoryAmount[];
}

export interface BalancePoint {
  date: string;
  balance: string;
}

// How much the user can move toward a goal or savings without running short
// before payday. null unless Money.flexible_status is "ready".
export interface FlexibleSummary {
  // The lowest the balance is projected to go before the next pay
  // (server/flexible): exactly balance, plus income_due and less bills_due
  // by low_date, less everyday_by_low and margin_by_low.
  projected_low: string;
  balance: string;
  // The day it bottoms out (YYYY-MM-DD), low_days ahead; the day the number
  // describes when the balance only grows.
  low_date: string;
  low_days: number;
  everyday_by_low: string;
  // Room for busier days than average.
  margin_by_low: string;
  set_aside: string;
  cushion: string;
  // What "Automatic" would give, even while a custom amount is in effect.
  auto_cushion: string;
  // Share of typical_month_spend that "Automatic" keeps, e.g. 0.15.
  auto_cushion_share: number;
  typical_month_spend: string;
  // true = the app-chosen cushion, false = one the user set themselves.
  cushion_is_auto: boolean;
  ready_now: string;
  // How much projected_low moved over the last month, negative when it fell;
  // null until there's one from a month ago to compare against.
  monthly_change: string | null;
  // YYYY-MM-DD; null when none is due within the next weeks.
  next_pay: string | null;
  // Before next_pay, soonest first.
  bills_due: FlexibleBillDue[];
  income_due: FlexibleIncomeDue[];
  // Tracked bills with nothing due before next_pay.
  bills_not_due: FlexibleBillNotDue[];
  daily_rate: string;
  everyday: FlexibleEveryday;
  // The last bank update (YYYY-MM-DD) when it is over two days old - the
  // number then describes that day, not today; null while fresh.
  stale_since: string | null;
  // Pay that came well before its date, counted as that date's pay until
  // the user says whether it was, or was extra; null when nothing to ask.
  early_pay: FlexibleEarlyPay | null;
  // Recent pay keeps landing on this schedule instead of the one set up.
  payday_moved: FlexiblePaydayMoved | null;
}

export interface FlexibleEarlyPay {
  income_id: string;
  transaction_id: string;
  date: string;
  amount: string;
  // The payday it's counted for.
  due: string;
}

export interface FlexiblePaydayMoved {
  schedule: "monthly" | "last_working_day" | "every_days" | "irregular";
  day_of_month: number | null;
  every_days: number | null;
}

// What daily_rate was measured from: money out over days, less what isn't
// everyday spending.
export interface FlexibleEveryday {
  days: number;
  money_out: string;
  bills: string;
  wishes: string;
  moved: string;
  // Too big to be a habit; negative when it came in.
  one_offs: { name: string; date: string; amount: string }[];
}

export interface FlexibleIncomeDue {
  name: string;
  amount: string;
  due: string;
}

export interface FlexibleBillNotDue {
  name: string;
  // Null when it has no payment yet to learn its amount from.
  next: string | null;
}

export interface FlexibleBillDue {
  id: string;
  name: string;
  amount: string;
  due: string;
  // False for a payment Flexible found recurring in the bank data that no
  // tracked item covers.
  tracked: boolean;
}

// needs_setup: no payday yet; not_enough_history: under a week of spending,
// or pay with no schedule that hasn't come yet.
export type FlexibleStatus = "ready" | "needs_setup" | "not_enough_history";

// One Expenses tab's figures: every bank (the Overview) or one bank's, in
// that view's currency.
export interface ExpensesSummary {
  this_month_spend: string;
  spend_change_percent: number | null;
  current_balance: string;
  // Booked minus available: money on hold (card authorisations etc.) that
  // current_balance still includes. "0.00" when the bank reports none.
  pending_amount: string;
  currency: string;
  // Figures mix in other currencies at ECB/NBP reference rates: approximate.
  converted: boolean;
  // Today's rate from currency to the primary one when they differ; null otherwise.
  primary_rate: number | null;
  // What open wishes set aside on this view's accounts, in currency.
  set_aside: string;
  // Accounts in a currency no exchange rate covers: left out of every figure.
  excluded_accounts: number;
  // has_transactions is all-time; month_transaction_count is this calendar
  // month only (0 right after a month rolls over, before the next sync).
  has_transactions: boolean;
  month_transaction_count: number;
  // Up to a year, oldest first; the last is this month.
  monthly_trend: MonthlyTrendPoint[];
  balance_history: BalancePoint[];
}

export interface ExpensesPage {
  transactions: ExpenseTransaction[];
  next_cursor: string | null;
}

export async function getExpensesSummary(bank: string | null): Promise<ExpensesSummary> {
  const qs = bank ? `?bank=${encodeURIComponent(bank)}` : "";
  const res = await fetch(apiUrl(`/bank/expenses/summary${qs}`), { credentials: "include" });
  if (!res.ok) throw new Error("failed to load expenses summary");
  return res.json();
}

export interface ExpenseMonthMerchants {
  month: string; // "YYYY-MM"
  // Biggest merchant first. name is "" when nothing names it; payments is 0
  // for what isn't a transaction.
  by_category: { category: string; merchants: { name: string; amount: string; payments: number }[] }[];
}

// Who monthly_trend's amounts were paid to.
export async function getExpensesMerchants(bank: string | null): Promise<ExpenseMonthMerchants[]> {
  const qs = bank ? `?bank=${encodeURIComponent(bank)}` : "";
  const res = await fetch(apiUrl(`/bank/expenses/merchants${qs}`), { credentials: "include" });
  if (!res.ok) throw new Error("failed to load merchants");
  const body: { months: ExpenseMonthMerchants[] } = await res.json();
  return body.months;
}

// What the user has across every bank, in their primary currency - what
// goals and Flexible measure against, whichever bank tab is open.
export interface Money {
  current_balance: string;
  pending_amount: string;
  // What open wishes set aside across every account (lib/wishes-api.ts).
  set_aside: string;
  flexible: FlexibleSummary | null;
  flexible_status: FlexibleStatus;
  currency: string;
  converted: boolean;
  excluded_accounts: number;
  has_transactions: boolean;
}

export async function getMoney(): Promise<Money> {
  const res = await fetch(apiUrl("/users/me/money"), { credentials: "include" });
  if (!res.ok) throw new Error("failed to load balance");
  return res.json();
}

// limit: one of the server's page sizes (25, 50, 100, 200); its default
// otherwise.
export async function getExpensesPage(
  filters: ExpensesFilterState,
  cursor?: string,
  limit?: 25 | 50 | 100 | 200,
): Promise<ExpensesPage> {
  const params = filtersToSearchParams(filters);
  if (cursor) params.set("cursor", cursor);
  if (limit) params.set("limit", String(limit));
  const query = params.toString();
  const res = await fetch(apiUrl(`/bank/expenses${query ? `?${query}` : ""}`), {
    credentials: "include",
  });
  if (!res.ok) throw new Error("failed to load expenses");
  return res.json();
}

// Unpaginated - returns every transaction matching `filters`, not just
// whatever pages happen to be loaded client-side. Used by the export
// button so a filtered download is always complete (see
// server/expenses/expenses.go's ExportExpenses).
export async function getExpensesExport(
  filters: ExpensesFilterState,
): Promise<ExpenseTransaction[]> {
  const query = filtersToSearchParams(filters).toString();
  const res = await fetch(apiUrl(`/bank/expenses/export${query ? `?${query}` : ""}`), {
    credentials: "include",
  });
  if (!res.ok) throw new Error("failed to export expenses");
  const body: ExpensesPage = await res.json();
  return body.transactions;
}

// A re-categorize pass runs on the server in the background; poll its run
// for progress. Starting while one is running returns that one.
export interface RecategorizeRun {
  id: string;
  status: "running" | "succeeded" | "failed";
  total: number;
  processed: number;
  changed: number;
  started_at: string;
  finished_at: string | null;
}

export async function startRecategorize(): Promise<RecategorizeRun> {
  const res = await fetch(apiUrl("/bank/expenses/recategorize"), {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) throw new Error("failed to start recategorize");
  return res.json();
}

export async function getRecategorizeRun(id: string): Promise<RecategorizeRun> {
  const res = await fetch(apiUrl(`/bank/expenses/recategorize/${encodeURIComponent(id)}`), {
    credentials: "include",
  });
  if (!res.ok) throw new Error("failed to load recategorize progress");
  return res.json();
}

export interface TransactionEdit {
  category?: string;
  title?: string;
}

export const REPORT_REASONS = [
  { value: "wrong_merchant", label: "Wrong name" },
  { value: "wrong_category", label: "Wrong category" },
  { value: "not_a_merchant", label: "Not a shop" },
  { value: "other", label: "Something else" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["value"];

export interface TransactionReport {
  reason: ReportReason;
  note?: string;
  suggested_title?: string;
  suggested_category?: string;
}

export async function reportTransaction(id: string, report: TransactionReport): Promise<{ reported: boolean }> {
  const res = await fetch(apiUrl(`/bank/transactions/${encodeURIComponent(id)}/report`), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(report),
  });
  if (!res.ok) throw new Error("failed to report transaction");
  return res.json();
}

// See server/payments.
export interface PaymentSeries {
  id: string;
  displayName: string;
  category: string;
  currency: string;
  amountMean: number;
  amountVaries: boolean;
  occurrenceCount: number;
  firstSeen: string;
  lastSeen: string;
  avgIntervalDays: number | null;
  confidence: number;
  status: string;
  // Groups several amount-banded series under one real merchant (see
  // server/db/migrations/00010_merchants.sql) - null for a fingerprint
  // that never matched a specific-merchant pattern. Pickers group by this
  // to collapse duplicate-looking cards for the same merchant.
  merchantId: string | null;
}

export async function getPaymentSeries(status: string = "suggested"): Promise<PaymentSeries[]> {
  const res = await fetch(apiUrl(`/payment-series?status=${encodeURIComponent(status)}`), {
    credentials: "include",
  });
  if (!res.ok) throw new Error("failed to load recurring payment suggestions");
  return res.json();
}

export async function dismissPaymentSeries(id: string): Promise<void> {
  const res = await fetch(apiUrl(`/payment-series/${encodeURIComponent(id)}/dismiss`), {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) throw new Error("failed to dismiss suggestion");
}

// Dismisses exactly these suggestions (the ones on screen).
export async function dismissPaymentSeriesBatch(ids: string[]): Promise<void> {
  const res = await fetch(apiUrl("/payment-series/dismiss"), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) throw new Error("failed to dismiss suggestions");
}

export async function restorePaymentSeries(id: string): Promise<void> {
  const res = await fetch(apiUrl(`/payment-series/${encodeURIComponent(id)}/restore`), {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) throw new Error("failed to restore suggestion");
}

export async function categorizePaymentSeries(
  id: string,
  patch: { category: string; cleanName?: string },
): Promise<void> {
  const res = await fetch(apiUrl(`/payment-series/${encodeURIComponent(id)}/categorize`), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error("failed to categorize");
}

// The caller's connected accounts, transactions and balances as one JSON
// file, from this instance's database (see server/bank/export.go).
export async function downloadBankExport(): Promise<void> {
  const res = await fetch(apiUrl("/me/export/bank"), { credentials: "include" });
  if (!res.ok) throw new Error("failed to export bank data");
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = `relorum-bank-export-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
