"use client";

import { useCallback, useState } from "react";
import { useAuth } from "./auth-context";
import type { PaletteColor } from "./palette";
import { refundInCash, unlinkRefund, type CashRefundInput } from "./refunds-api";
import {
  createAccount as apiCreateAccount,
  deleteAccount as apiDeleteAccount,
  deleteLoggedTransaction,
  editLoggedTransaction,
  logTransaction,
  getAccounts,
  renameAccount as apiRenameAccount,
  setAccountColor as apiSetAccountColor,
  setAccountBalance as apiSetAccountBalance,
  type Account,
  type LoggedTransactionInput,
} from "./accounts-api";

// Shared: Settings edits manual accounts, wishes pick the account money is
// set aside on. A changed balance changes the totals, so onChanged follows.
// The provider loads it, and again whenever the bank connections change.
export function useAccounts({ onChanged }: { onChanged: () => void }) {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accountsFailed, setAccountsFailed] = useState(false);

  const refreshAccounts = useCallback(async () => {
    if (!user) return;
    setAccountsLoading(true);
    try {
      setAccounts(await getAccounts());
      setAccountsFailed(false);
    } catch {
      setAccountsFailed(true);
    } finally {
      setAccountsLoading(false);
    }
  }, [user]);

  const apply = useCallback(
    async (change: Promise<Account[]>) => {
      setAccounts(await change);
      onChanged();
    },
    [onChanged],
  );

  // A logged transaction moves its account's balance; the response carries
  // no accounts, so they're reloaded.
  const logged = useCallback(
    async (change: Promise<unknown>) => {
      await change;
      await refreshAccounts();
      onChanged();
    },
    [refreshAccounts, onChanged],
  );

  return {
    accounts,
    accountsLoading,
    accountsFailed,
    refreshAccounts,
    createAccount: (input: { name: string; currency: string; balance: number }) => apply(apiCreateAccount(input)),
    renameAccount: (id: string, name: string) => apply(apiRenameAccount(id, name)),
    setAccountColor: (id: string, color: PaletteColor) => apply(apiSetAccountColor(id, color)),
    setAccountBalance: (id: string, balance: number) => apply(apiSetAccountBalance(id, balance)),
    deleteAccount: (id: string) => apply(apiDeleteAccount(id)),
    logTransaction: (input: LoggedTransactionInput) => logged(logTransaction(input)),
    editLoggedTransaction: (id: string, input: LoggedTransactionInput) => logged(editLoggedTransaction(id, input)),
    deleteLoggedTransaction: (id: string) => logged(deleteLoggedTransaction(id)),
    refundInCash: (purchaseId: string, input: CashRefundInput) => logged(refundInCash(purchaseId, input)),
    undoCashRefund: (purchaseId: string, refundId: string) => logged(unlinkRefund(purchaseId, refundId)),
  };
}
