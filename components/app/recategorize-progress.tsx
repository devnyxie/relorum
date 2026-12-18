"use client";

import { toast } from "sonner";
import { getRecategorizeRun, startRecategorize, type RecategorizeRun } from "@/lib/bank-api";
import { followRun } from "@/lib/follow-run";
import { RunProgress, runToastOptions } from "./run-toast";

const TOAST_ID = "recategorize";

function progress(run: RecategorizeRun) {
  if (run.total === 0) return <RunProgress fraction={null} detail="Getting started…" />;
  // The last step after every transaction is through has no count of its own.
  if (run.processed >= run.total) return <RunProgress fraction={null} detail="Matching recurring payments…" />;
  return <RunProgress fraction={run.processed / run.total} detail={`${run.processed} of ${run.total} transactions`} />;
}

function showProgress(run: RecategorizeRun) {
  toast.loading("Re-categorizing", { ...runToastOptions, id: TOAST_ID, description: progress(run) });
}

function showResult(run: RecategorizeRun) {
  if (run.status === "failed") {
    toast.error("Re-categorize failed", { id: TOAST_ID, description: undefined, duration: 5000 });
    return;
  }
  toast.success(
    run.changed > 0
      ? `Re-categorized ${run.changed} transaction${run.changed === 1 ? "" : "s"}`
      : "Everything was already categorized",
    { id: TOAST_ID, description: undefined, duration: 4000 },
  );
}

// Starts (or rejoins) the server's re-categorize pass and keeps one toast
// updated until it ends. Resolves once it has, whether or not the caller is
// still mounted - the toast lives outside the page.
export async function recategorizeWithProgress(): Promise<RecategorizeRun | null> {
  let run: RecategorizeRun;
  try {
    run = await startRecategorize();
  } catch {
    toast.error("Couldn't start re-categorizing", { id: TOAST_ID, description: undefined });
    return null;
  }
  showProgress(run);

  const finished = await followRun(run, getRecategorizeRun, showProgress);
  if (!finished) {
    toast.error("Lost track of re-categorizing. Refresh to see the result.", { id: TOAST_ID, description: undefined });
    return null;
  }
  showResult(finished);
  return finished;
}
