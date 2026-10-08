"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { followBankSync } from "@/components/app/bank-sync-progress";
import { useAuth } from "./auth-context";
import {
  getBankStatus,
  startBankSync,
  type BankConnection,
  type BankSyncRun,
  type BankSyncStatus,
} from "./bank-api";

export type BankState = "loading" | "error" | "none" | "connected";

// The one answer to "is a bank connected, and is it syncing?" for every page.
// A sync running on the server - whoever started it, the connect callback
// included - is followed here exactly once, with one toast.
export function useBankStatus({ onSynced }: { onSynced: () => void }) {
  const { user } = useAuth();
  const [bankState, setBankState] = useState<BankState>("loading");
  const [bankConnections, setBankConnections] = useState<BankConnection[]>([]);
  const [bankSync, setBankSync] = useState<BankSyncStatus | null>(null);
  const [bankSyncing, setBankSyncing] = useState(false);
  // Bumped after each successful sync, for views that refetch on it.
  const [bankSyncCount, setBankSyncCount] = useState(0);
  const followed = useRef(new Set<string>());

  const refreshBank = useCallback(async () => {
    if (!user) return;
    try {
      const { connections, sync } = await getBankStatus();
      setBankConnections(connections ?? []);
      setBankSync(sync ?? null);
      setBankState(connections?.length ? "connected" : "none");
    } catch {
      setBankState("error");
    }
  }, [user]);

  const follow = useCallback(
    async (run: BankSyncRun) => {
      if (followed.current.has(run.id)) return;
      followed.current.add(run.id);
      setBankSyncing(true);
      const finished = await followBankSync(run);
      setBankSyncing(false);
      await refreshBank();
      if (finished?.status === "succeeded") {
        setBankSyncCount((n) => n + 1);
        onSynced();
      }
    },
    [refreshBank, onSynced],
  );

  useEffect(() => {
    refreshBank();
  }, [refreshBank]);

  useEffect(() => {
    if (bankSync?.run?.status === "running") follow(bankSync.run);
  }, [bankSync, follow]);

  const syncBank = useCallback(async () => {
    try {
      await follow(await startBankSync());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sync failed", { id: "bank-sync" });
    }
  }, [follow]);

  return { bankState, bankConnections, bankSync, bankSyncing, bankSyncCount, refreshBank, syncBank };
}
