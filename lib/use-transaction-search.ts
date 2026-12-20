"use client";

import { useEffect, useState } from "react";
import { getExpensesPage, type ExpenseTransaction } from "./bank-api";
import { DEFAULT_FILTERS } from "./expenses-filters";

// The newest transactions matching `query` (merchant, item or note), or
// the newest of all with an empty query. Null until the first answer.
export function useTransactionSearch(query: string, enabled: boolean, count = 5) {
  const [results, setResults] = useState<ExpenseTransaction[] | null>(null);
  const q = query.trim();

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const timer = setTimeout(
      async () => {
        try {
          const page = await getExpensesPage({ ...DEFAULT_FILTERS, q }, undefined, 25);
          if (!cancelled) setResults(page.transactions.slice(0, count));
        } catch {
          if (!cancelled) setResults([]);
        }
      },
      q ? 200 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, enabled, count]);

  return results;
}
