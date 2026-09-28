"use client";

import { useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Goal } from "@/lib/goals-api";
import { GoalRow } from "./goal-row";

// One component, one look, on both Home and Expenses - no Card, no boxed
// panel. `full` (Expenses) only adds each row's own pace caption and a
// collapsible "done" section; `compact` (Home) is the same borderless
// glance with those two things omitted. Both open the same
// goal-detail-sheet.tsx on tap, where Deposit/Mark done/Delete/editing
// actually live - a row itself never carries more than it shows.
export function GoalsWidget({
  goals,
  currency,
  variant = "full",
  onOpen,
  onNew,
}: {
  goals: Goal[];
  currency: string;
  variant?: "full" | "compact";
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const full = variant === "full";
  const active = goals.filter((g) => !g.completed);
  const completed = full ? goals.filter((g) => g.completed) : [];
  const [showCompleted, setShowCompleted] = useState(false);
  const rowProps = { currency, detailed: full, onOpen };

  const empty = active.length === 0 && completed.length === 0;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[11px] font-medium uppercase tracking-widest text-faint">Goals</h2>
        {/* Suppressed when empty - the dashed CTA below already says
            "+ New goal", so showing both is a duplicated affordance. */}
        {!empty && (
          <button
            type="button"
            onClick={onNew}
            aria-label="New goal"
            className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
          >
            <Plus className="h-4 w-4" />
          </button>
        )}
      </div>

      {empty ? (
        <button
          type="button"
          onClick={onNew}
          className="flex w-full items-center justify-between rounded-lg border border-dashed border-border px-3 py-2.5 text-left text-[13px] text-muted-foreground transition-colors hover:border-accent/60 hover:text-foreground"
        >
          <span>Saving toward something? Start a goal to reserve part of your balance for it.</span>
          <span className="shrink-0 font-medium text-accent">+ New goal</span>
        </button>
      ) : (
        <div>
          {active.length > 0 && (
            <ul>
              {active.map((goal) => (
                <GoalRow key={goal.id} goal={goal} {...rowProps} />
              ))}
            </ul>
          )}
          {completed.length > 0 && (
            <div className="border-t border-border">
              <button
                type="button"
                onClick={() => setShowCompleted((s) => !s)}
                className="flex w-full items-center justify-between gap-2 py-2.5 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
              >
                <span>{showCompleted ? "Hide" : "Show"} {completed.length} done</span>
                <ChevronDown className={cn("size-3.5 transition-transform", showCompleted && "rotate-180")} />
              </button>
              {showCompleted && (
                <ul>
                  {completed.map((goal) => (
                    <GoalRow key={goal.id} goal={goal} {...rowProps} />
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
