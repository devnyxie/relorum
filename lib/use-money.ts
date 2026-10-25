"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "./auth-context";
import { getMoney, type Money } from "./bank-api";
import type { Goal } from "./goals-api";

// Shared (not per-page): what the user has across every bank, read by goals,
// Flexible and setup. Any mutation that affects it - a transaction's
// category, a goal's reserve - triggers one refresh instead of each page
// keeping its own copy.
export function useMoney(goals: Goal[]) {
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

  // goals_reserve is derived server-side from the user's goals, so refetch
  // whenever the shared goals array changes reference - after any goal
  // mutation - not just on mount.
  useEffect(() => {
    refreshMoney();
  }, [refreshMoney, goals]);

  return { money, moneyLoading, moneyFailed, refreshMoney };
}
