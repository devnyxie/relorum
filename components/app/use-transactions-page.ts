import { useCallback, useEffect, useRef, useState } from "react";
import { getExpensesPage, type ExpenseTransaction } from "@/lib/bank-api";
import { filtersKey, type ExpensesFilterState } from "@/lib/expenses-filters";

// Fetches exactly one page per call, server-sorted/filtered - replaces
// the old eager-"load every page on mount" pattern, which only worked
// because there was no filtering yet and made every transaction sit in
// memory regardless of what was actually visible. Resets to a fresh
// first page whenever `filters` changes (sort, a filter, or page size),
// and appends on `loadMore()` under the *same* filters snapshot.
export function useTransactionsPage(filters: ExpensesFilterState, enabled = true) {
  const [transactions, setTransactions] = useState<ExpenseTransaction[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);

  // Guards against a slow response from a stale filter set landing after
  // a newer one already started - only the request whose key still
  // matches the latest one requested gets to update state.
  const requestKeyRef = useRef<string>("");
  // `filters` is a fresh object every render (reconstructed from the URL)
  // even when its values are unchanged, so `loadMore` reads the latest
  // one through a ref instead of closing over the render-local variable.
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const key = filtersKey(filters);

  const fetchFirstPage = useCallback(async (f: ExpensesFilterState, requestKey: string) => {
    setLoading(true);
    setError(false);
    try {
      const page = await getExpensesPage(f);
      if (requestKeyRef.current !== requestKey) return;
      setTransactions(page.transactions);
      setNextCursor(page.next_cursor);
    } catch {
      if (requestKeyRef.current !== requestKey) return;
      setError(true);
    } finally {
      if (requestKeyRef.current === requestKey) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    requestKeyRef.current = key;
    fetchFirstPage(filters, key);
    // `filters` is intentionally not a dependency beyond its serialized
    // `key` - a new object with the same values must not refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, fetchFirstPage]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || !enabled) return;
    const requestKey = key;
    setLoadingMore(true);
    try {
      const page = await getExpensesPage(filtersRef.current, nextCursor);
      if (requestKeyRef.current !== requestKey) return;
      setTransactions((prev) => [...prev, ...page.transactions]);
      setNextCursor(page.next_cursor);
    } catch {
      if (requestKeyRef.current !== requestKey) return;
      setError(true);
    } finally {
      if (requestKeyRef.current === requestKey) setLoadingMore(false);
    }
  }, [key, nextCursor, enabled]);

  const reload = useCallback(
    () => fetchFirstPage(filtersRef.current, key),
    [fetchFirstPage, key],
  );

  return { transactions, setTransactions, nextCursor, loading, loadingMore, error, loadMore, reload };
}
