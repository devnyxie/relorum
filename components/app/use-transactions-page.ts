import { useCallback, useEffect, useRef, useState } from "react";
import { getExpensesPage, type ExpenseTransaction } from "@/lib/bank-api";
import { filtersKey, type ExpensesFilterState } from "@/lib/expenses-filters";

// "first": the list itself failed to load; "more": the next chunk did.
export type TransactionsError = "first" | "more" | null;

// Server-sorted, server-filtered transactions loaded a chunk at a time.
// New filters start over from the first chunk; rows already on screen stay
// (dimmed by the caller) until the new ones arrive.
export function useTransactionsPage(filters: ExpensesFilterState, enabled = true) {
  const [transactions, setTransactions] = useState<ExpenseTransaction[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<TransactionsError>(null);

  // Only the response for the latest filters may update state.
  const requestKeyRef = useRef("");
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const key = filtersKey(filters);

  // Fetches chunks until at least `atLeast` rows are in, so a refresh keeps
  // what the user had already scrolled through.
  const fetchFrom = useCallback(async (f: ExpensesFilterState, requestKey: string, atLeast: number) => {
    setLoading(true);
    setError(null);
    try {
      const rows: ExpenseTransaction[] = [];
      let cursor: string | null = null;
      do {
        const page = await getExpensesPage(f, cursor ?? undefined);
        if (requestKeyRef.current !== requestKey) return;
        rows.push(...page.transactions);
        cursor = page.next_cursor;
      } while (cursor && rows.length < atLeast);
      setTransactions(rows);
      setNextCursor(cursor);
    } catch {
      if (requestKeyRef.current === requestKey) setError("first");
    } finally {
      if (requestKeyRef.current === requestKey) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    requestKeyRef.current = key;
    fetchFrom(filtersRef.current, key, 0);
  }, [key, enabled, fetchFrom]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || !enabled || loadingMore) return;
    const requestKey = key;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await getExpensesPage(filtersRef.current, nextCursor);
      if (requestKeyRef.current !== requestKey) return;
      setTransactions((prev) => [...prev, ...page.transactions]);
      setNextCursor(page.next_cursor);
    } catch {
      if (requestKeyRef.current === requestKey) setError("more");
    } finally {
      if (requestKeyRef.current === requestKey) setLoadingMore(false);
    }
  }, [key, nextCursor, enabled, loadingMore]);

  const loaded = transactions.length;
  const refresh = useCallback(() => fetchFrom(filtersRef.current, key, loaded), [fetchFrom, key, loaded]);
  const retry = error === "more" ? loadMore : refresh;

  return { transactions, setTransactions, nextCursor, loading, loadingMore, error, loadMore, refresh, retry };
}
