"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { followBankSync } from "@/components/app/bank-sync-progress";
import { useAuth } from "./auth-context";
import {
  bankLabel,
  getBankStatus,
  startBankConnectionSync,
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
  // Banks with a sync in flight; any at all reads as "syncing".
  const [syncingConnections, setSyncingConnections] = useState<ReadonlySet<string>>(new Set());
  const bankSyncing = syncingConnections.size > 0;
  // Bumped after each successful sync, for views that refetch on it.
  const [bankSyncCount, setBankSyncCount] = useState(0);
  const followed = useRef(new Set<string>());
  // Read when a run starts, to name its bank in the toast.
  const connectionsRef = useRef<BankConnection[]>([]);
  useEffect(() => {
    connectionsRef.current = bankConnections;
  }, [bankConnections]);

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
      const key = run.connection_id ?? run.id;
      const connection = connectionsRef.current.find((c) => c.id === run.connection_id);
      const bankName = connection && bankLabel(connection);
      setSyncingConnections((prev) => new Set(prev).add(key));
      const finished = await followBankSync(run, connectionsRef.current.length > 1 ? bankName : undefined);
      setSyncingConnections((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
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

  // Follow whatever is running on the server, whoever started it.
  useEffect(() => {
    for (const conn of bankConnections) {
      if (conn.sync?.run?.status === "running") follow(conn.sync.run);
    }
    if (bankSync?.run?.status === "running") follow(bankSync.run);
  }, [bankConnections, bankSync, follow]);

  // Opening the app (or coming back to it) refreshes banks the server
  // considers stale; nothing to say when none are.
  const refreshStale = useCallback(async () => {
    try {
      await Promise.all((await startBankSync("app_open")).map(follow));
    } catch {
      // Up to date, rate-limited or no bank: all fine to ignore here.
    }
  }, [follow]);

  const hasBank = bankState === "connected";
  useEffect(() => {
    if (!hasBank) return;
    refreshStale();
    const onVisible = () => document.visibilityState === "visible" && refreshStale();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [hasBank, refreshStale]);

  const reportStartError = (err: unknown) =>
    toast.error(err instanceof Error ? err.message : "Sync failed", { id: "bank-sync-start" });

  const syncBank = useCallback(async () => {
    try {
      await Promise.all((await startBankSync()).map(follow));
    } catch (err) {
      reportStartError(err);
    }
  }, [follow]);

  const syncConnection = useCallback(
    async (connectionId: string) => {
      try {
        await follow(await startBankConnectionSync(connectionId));
      } catch (err) {
        reportStartError(err);
      }
    },
    [follow],
  );

  const isConnectionSyncing = useCallback(
    (connectionId: string) => syncingConnections.has(connectionId),
    [syncingConnections],
  );

  return {
    bankState,
    bankConnections,
    bankSync,
    bankSyncing,
    bankSyncCount,
    refreshBank,
    syncBank,
    syncConnection,
    isConnectionSyncing,
  };
}
