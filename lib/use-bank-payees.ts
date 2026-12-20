"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "./auth-context";
import { getBankPayees, type BankPayee } from "./items-api";
import type { Item } from "./domain";

// What the bank found to start items from, kept ready so the add-item and
// link dialogs open with it in place instead of loading and resizing.
// Refetched in the background when items change (who holds a payee) - a
// bank sync refreshes items too - and whenever a dialog asks.
export function useBankPayees(items: Item[]) {
  const { user } = useAuth();
  const [bankPayees, setBankPayees] = useState<BankPayee[] | null>(null);
  const inflight = useRef<Promise<void> | null>(null);

  const refreshBankPayees = useCallback(() => {
    if (!user) return Promise.resolve();
    inflight.current ??= getBankPayees()
      .then(setBankPayees)
      .catch(() => setBankPayees((prev) => prev ?? []))
      .finally(() => {
        inflight.current = null;
      });
    return inflight.current;
  }, [user]);

  useEffect(() => {
    if (!user) {
      setBankPayees(null);
      return;
    }
    refreshBankPayees();
  }, [user, items, refreshBankPayees]);

  return { bankPayees, refreshBankPayees };
}
