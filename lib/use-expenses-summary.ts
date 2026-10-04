"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "./auth-context";
import { getExpensesSummary, type ExpensesSummary } from "./bank-api";
import type { Goal } from "./goals-api";

// Shared (not per-page) so any mutation that affects it - a transaction's
// category/title, a goal's reserve - can trigger one refresh function
// instead of each page keeping its own copy that only updates on mount.
export function useExpensesSummary(goals: Goal[]) {
  const { user } = useAuth();
  const [summary, setSummary] = useState<ExpensesSummary | null>(null);
  // Starts true - same reasoning as use-items.ts's `loading`.
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryFailed, setSummaryFailed] = useState(false);

  const refreshSummary = useCallback(async () => {
    if (!user) return;
    setSummaryLoading(true);
    try {
      setSummary(await getExpensesSummary());
      setSummaryFailed(false);
    } catch {
      // A bank-less account still gets a summary (has_transactions: false),
      // so a throw here is a real failure, not "nothing connected yet".
      setSummaryFailed(true);
    } finally {
      setSummaryLoading(false);
    }
  }, [user]);

  // summary.goals_reserve is derived server-side from the user's goals
  // (server/expenses/summary.go), so refetch whenever the shared goals
  // array changes reference - i.e. after any goal mutation - not just on
  // mount. Causes one harmless extra fetch right after the initial goals
  // load resolves; not worth guarding against.
  useEffect(() => {
    refreshSummary();
  }, [refreshSummary, goals]);

  return { summary, summaryLoading, summaryFailed, refreshSummary };
}
