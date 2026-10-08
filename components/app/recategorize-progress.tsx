"use client";

import { toast } from "sonner";
import { getRecategorizeRun, startRecategorize, type RecategorizeRun } from "@/lib/bank-api";
import { followRun } from "@/lib/follow-run";

const TOAST_ID = "recategorize";

function ProgressBar({ run }: { run: RecategorizeRun }) {
  const fraction = run.total > 0 ? run.processed / run.total : 0;
  const finishing = run.total > 0 && run.processed >= run.total;
  return (
    <div className="mt-1 flex w-56 flex-col gap-1.5">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={run.total}
        aria-valuenow={run.processed}
        className="h-1 overflow-hidden rounded-full bg-foreground/10"
      >
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-500 ease-out"
          style={{ width: `${Math.round(fraction * 100)}%` }}
        />
      </div>
      <span className="text-caption tabular-nums text-muted-foreground">
        {run.total === 0
          ? "Getting started…"
          : finishing
            ? "Matching recurring payments…"
            : `${run.processed} of ${run.total} transactions`}
      </span>
    </div>
  );
}

function showProgress(run: RecategorizeRun) {
  toast.loading("Re-categorizing", { id: TOAST_ID, description: <ProgressBar run={run} />, duration: Infinity });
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
    toast.error("Couldn't start re-categorizing", { id: TOAST_ID });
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
