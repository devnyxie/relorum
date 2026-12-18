"use client";

import type { ExternalToast } from "sonner";

// The look of a toast that follows a long server job (re-categorizing, a bank
// sync): the title says what runs, RunProgress below it fills the toast's
// width. Sonner centres its icon on the whole toast, so these pin it to the
// title line instead.
export const runToastOptions: ExternalToast = {
  duration: Infinity,
  classNames: { toast: "items-start!", icon: "mt-0.5" },
};

// fraction null: the job can't say how far along it is.
export function RunProgress({ fraction, detail }: { fraction: number | null; detail: string }) {
  const percent = fraction === null ? null : Math.round(Math.min(1, Math.max(0, fraction)) * 100);
  return (
    <div className="mt-1.5 flex w-full flex-col gap-1.5">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent ?? undefined}
        aria-valuetext={detail}
        className="relative h-1 w-full overflow-hidden rounded-full bg-foreground/10"
      >
        {percent === null ? (
          <div className="run-indeterminate absolute inset-y-0 w-2/5 rounded-full bg-accent" />
        ) : (
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-500 ease-out"
            style={{ width: `${percent}%` }}
          />
        )}
      </div>
      <div className="flex items-baseline justify-between gap-3 text-caption tabular-nums text-muted-foreground">
        <span className="min-w-0 truncate">{detail}</span>
        {percent !== null && <span className="shrink-0">{percent}%</span>}
      </div>
    </div>
  );
}
