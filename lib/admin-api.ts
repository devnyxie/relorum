import { apiUrl } from "./api-config";
import type { ReportReason } from "./bank-api";

// Every function here hits an /admin/* route (see server/admin.go and
// server/merchant_categories.go) - all gated server-side by requireAdmin,
// not just requireAuth. Only used from components under app/admin/.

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
