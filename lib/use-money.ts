"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "./auth-context";
import { getMoney, type Money } from "./bank-api";
import type { Wish } from "./wishes-api";

// Shared (not per-page): what the user has across every bank, read by the
// wishlist, Flexible and setup. Any mutation that affects it - a
// transaction's category, money set aside for a wish - triggers one refresh
// instead of each page keeping its own copy.
export function useMoney(wishes: Wish[]) {
  const { user } = useAuth();
  const [money, setMoney] = useState<Money | null>(null);
  // Starts true - same reasoning as use-items.ts's `loading`.
  const [moneyLoading, setMoneyLoading] = useState(true);
  const [moneyFailed, setMoneyFailed] = useState(false);

  const refreshMoney = useCallback(async () => {
    if (!user) return;
    setMoneyLoading(true);
    try {
      setMoney(await getMoney());
      setMoneyFailed(false);
    } catch {
      // A bank-less account still gets an answer (has_transactions: false),
      // so a throw here is a real failure, not "nothing connected yet".
      setMoneyFailed(true);
    } finally {
      setMoneyLoading(false);
    }
  }, [user]);

  // set_aside is derived server-side from the wishes, so refetch whenever
  // the shared list changes reference - after any wish mutation.
  useEffect(() => {
    refreshMoney();
  }, [refreshMoney, wishes]);

  return { money, moneyLoading, moneyFailed, refreshMoney };
}
