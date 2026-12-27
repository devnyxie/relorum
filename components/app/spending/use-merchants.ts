import { useCallback, useEffect, useMemo, useState } from "react";
import { type ExpenseMonthMerchants, getExpensesMerchants } from "@/lib/bank-api";
import { type MerchantRows, merchantRows } from "@/lib/merchant-rows";
import type { SpendingHistory } from "@/lib/spending-history";

export interface Merchants {
  // null until loaded.
  rows: MerchantRows | null;
  failed: boolean;
  retry: () => void;
}

// Who every month's spending went to, loaded once a month is opened and again when the spending changes.
export function useMerchants(bank: string | null, history: SpendingHistory, wanted: boolean): Merchants {
  const [loaded, setLoaded] = useState<{ history: SpendingHistory; months: ExpenseMonthMerchants[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const missing = wanted && !failed && loaded?.history !== history;

  useEffect(() => {
    if (!missing) return;
    let current = true;
    getExpensesMerchants(bank).then(
      (months) => current && setLoaded({ history, months }),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [bank, history, missing]);

  const rows = useMemo(() => loaded && merchantRows(loaded.months), [loaded]);
  const retry = useCallback(() => setFailed(false), []);
  return { rows, failed: failed && rows === null, retry };
}
