"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useAppState } from "./app-state";
import { useAuth } from "./auth-context";

// What the connect callback's redirect reports. The first sync is already
// running on the server by then; the shared bank status follows it.
const CONNECT_RESULTS: Record<string, () => void> = {
  connected: () => toast.success("Bank connected", { id: "bank-result" }),
  denied: () => toast.info("Bank connection cancelled", { id: "bank-result" }),
  error: () => toast.error("Couldn't connect to your bank", { id: "bank-result" }),
};

// Consumes the ?bank=<result> the consent redirect lands with, on whichever
// page asked for it. The param is cleared first, so a re-run or remount
// finds nothing left to act on.
export function useBankConnectResult() {
  const { refresh } = useAuth();
  const { refreshBank } = useAppState();
  const result = useSearchParams().get("bank");
  useEffect(() => {
    if (!result) return;
    window.history.replaceState(null, "", window.location.pathname);
    CONNECT_RESULTS[result]?.();
    if (result === "connected") {
      refreshBank();
      // The server aligns the user's currency with the bank's on connect.
      refresh();
    }
  }, [result, refreshBank, refresh]);
}
