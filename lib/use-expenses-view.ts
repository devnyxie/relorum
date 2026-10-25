"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "./auth-context";
import { useAppState } from "./app-state";
import { getExpensesSummary, type ExpensesSummary } from "./bank-api";

// One Expenses tab's figures - every bank, or one bank's. Refetches when the
// tab changes and after each bank sync.
export function useExpensesView(bank: string | null) {
  const { user } = useAuth();
  const { bankSyncCount } = useAppState();
  const [view, setView] = useState<ExpensesSummary | null>(null);
  const [viewBank, setViewBank] = useState<string | null>(bank);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      setView(await getExpensesSummary(bank));
      setViewBank(bank);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [user, bank]);

  useEffect(() => {
    refresh();
  }, [refresh, bankSyncCount]);

  // A previous tab's figures never show under another tab's name.
  const current = viewBank === bank ? view : null;
  return { view: current, loading: loading || current === null, failed, refresh };
}
