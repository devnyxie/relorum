"use client";

import { toast } from "sonner";
import { getBankSyncRun, type BankSyncFailure, type BankSyncRun } from "@/lib/bank-api";
import { followRun } from "@/lib/follow-run";
import { RunProgress, runToastOptions } from "./run-toast";

export const FAILURE_MESSAGES: Record<BankSyncFailure, string> = {
  // A PSD2 rule on the bank's side - retrying right away won't help.
  rate_limited: "Your bank limits how often account data can be requested. Try again tomorrow.",
  bank_unreachable: "Couldn't reach your bank. Try again shortly.",
  internal: "Sync failed. Try again shortly.",
};

function resultMessage(run: BankSyncRun): string {
  const parts: string[] = [];
  if (run.new_transactions > 0) {
    parts.push(`Pulled ${run.new_transactions} new transaction${run.new_transactions === 1 ? "" : "s"}`);
  }
  if (run.recategorized > 0) parts.push(`recategorized ${run.recategorized}`);
  return parts.length > 0 ? parts.join(", ") : "Already up to date";
}

// Keeps one toast on a bank sync until it ends - one per run, so two banks
// syncing at once each keep their own. Resolves with the finished run, or
// null if it couldn't be followed.
export async function followBankSync(run: BankSyncRun, bankName?: string): Promise<BankSyncRun | null> {
  if (run.trigger === "scheduled" || run.trigger === "app_open") return followRun(run, getBankSyncRun);
  const TOAST_ID = `bank-sync-${run.id}`;
  const prefix = bankName ? `${bankName}: ` : "";
  if (run.status === "running") {
    toast.loading(bankName ? `Syncing ${bankName}` : "Syncing with your bank", {
      ...runToastOptions,
      id: TOAST_ID,
      description: <RunProgress fraction={null} detail="Checking for new transactions…" />,
    });
  }
  const finished = await followRun(run, getBankSyncRun);
  if (!finished) {
    toast.error("Lost track of the sync. Refresh to see the result.", { id: TOAST_ID, description: undefined, duration: 5000 });
    return null;
  }
  if (finished.status === "failed") {
    toast.error(prefix + FAILURE_MESSAGES[finished.failure ?? "internal"], { id: TOAST_ID, description: undefined, duration: 6000 });
  } else {
    toast.success(prefix + resultMessage(finished), { id: TOAST_ID, description: undefined, duration: 4000 });
  }
  return finished;
}
