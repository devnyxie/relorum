"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

  // Only the last request counts: a slower one for the previous tab would
  // replace this tab's figures and leave it loading.
  const latest = useRef(0);
  const refresh = useCallback(async () => {
    if (!user) return;
    const request = ++latest.current;
    setLoading(true);
    try {
      const next = await getExpensesSummary(bank);
      if (request !== latest.current) return;
      setView(next);
      setViewBank(bank);
      setFailed(false);
    } catch {
      if (request === latest.current) setFailed(true);
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [user, bank]);

  useEffect(() => {
    refresh();
  }, [refresh, bankSyncCount]);

  // A previous tab's figures never show under another tab's name.
  const current = viewBank === bank ? view : null;
  return { view: current, loading: loading || current === null, failed, refresh };
}
