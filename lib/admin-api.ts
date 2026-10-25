import { apiUrl } from "./api-config";
import type { ReportReason } from "./bank-api";

// Every function here hits an /admin/* route (see server/admin.go and
// server/merchant_categories.go) - all gated server-side by requireAdmin,
// not just requireAuth. Only used from components under app/admin/.

export interface WaitlistEntry {
  id: string;
  email: string;
  created_at: string;
}

export async function listWaitlist(): Promise<WaitlistEntry[]> {
  const res = await fetch(apiUrl("/admin/waitlist"), { credentials: "include" });
  if (!res.ok) throw new Error("failed to load waitlist");
  return res.json();
}

export interface ReportedTransaction {
  id: string;
  reporter_email: string;
  counterparty_name: string | null;
  description: string | null;
  category: string | null;
  amount: string | null;
  currency: string | null;
  reason: ReportReason;
  note: string | null;
  suggested_title: string | null;
  suggested_category: string | null;
  created_at: string;
}

export async function listReportedTransactions(): Promise<ReportedTransaction[]> {
  const res = await fetch(apiUrl("/admin/reported-transactions"), { credentials: "include" });
  if (!res.ok) throw new Error("failed to load reported transactions");
  return res.json();
}

export async function dismissReportedTransaction(id: string): Promise<void> {
  const res = await fetch(apiUrl(`/admin/reported-transactions/${encodeURIComponent(id)}`), {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) throw new Error("failed to dismiss report");
}

// Bundles each of the caller's connected accounts' info + full transaction
// history + current balances into one file, entirely from this app's own
// database - each account's data is only as fresh as its own
// last_synced_at (included in the export), not a live Enable Banking pull
// (see server/bank/export.go).
export async function downloadEnableBankingExport(): Promise<void> {
  const res = await fetch(apiUrl("/admin/debug/export"), { credentials: "include" });
  if (!res.ok) throw new Error("failed to export bank data");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "enable-banking-export.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Merchant categorization patterns are defined in
// server/merchant_categories_seed.go - a plain Go slice edited via pull
// request, not a live-writable database table. These two calls are
// read-only, purely informational.

export interface MerchantCategory {
  pattern: string;
  category: string;
  clean_name: string | null;
  priority: number;
  credit_debit: "CRDT" | "DBIT" | null;
}

export async function listMerchantCategories(): Promise<MerchantCategory[]> {
  const res = await fetch(apiUrl("/admin/merchant-categories"), { credentials: "include" });
  if (!res.ok) throw new Error("failed to load merchant categories");
  return res.json();
}

export interface CorrectionSuggestion {
  counterparty_name: string;
  category: string;
  count: number;
  last_seen: string;
  sample_description: string | null;
  suggested_pattern: string;
}

export async function getCorrectionSuggestions(): Promise<CorrectionSuggestion[]> {
  const res = await fetch(apiUrl("/admin/merchant-categories/suggestions"), {
    credentials: "include",
  });
  if (!res.ok) throw new Error("failed to load suggestions");
  return res.json();
}

export interface FxSourceStatus {
  id: string;
  name: string;
  priority: number;
  // null: never stale (legally fixed rates).
  maxStalenessDays: number | null;
  firstDate: string | null;
  lastDate: string | null;
  observations: number;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
}

export interface FxStatus {
  sources: FxSourceStatus[];
  coverage: {
    firstDay: string | null;
    lastDay: string | null;
    currencies: number;
    // Display currencies with no rate on the latest day.
    missingSelectable: string[];
  };
}

export async function getFxStatus(): Promise<FxStatus> {
  const res = await fetch(apiUrl("/admin/fx"), { credentials: "include" });
  if (!res.ok) throw new Error("failed to load exchange rate status");
  return res.json();
}
