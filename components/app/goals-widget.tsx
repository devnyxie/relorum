"use client";

import { useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Goal } from "@/lib/goals-api";
import { GoalRow } from "./goal-row";

// One card, one look, on both Home and Expenses. `full` (Expenses) adds each
// row's funding sentence and a collapsible "done" section; `compact` (Home)
// leaves both out. Rows open goal-detail-sheet.tsx, where editing lives.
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
    <Card className="shadow-(--shadow-elevated)">
      <CardContent className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[10px] font-medium uppercase tracking-widest text-faint">Goals</h2>
          <button
            type="button"
            onClick={onNew}
            className="-my-2 -mr-2 flex h-11 items-center gap-1 rounded-lg px-2 text-[13px] font-medium text-accent transition-colors active:bg-muted/60"
          >
            <Plus className="size-4" />
            New goal
          </button>
        </div>

        {empty ? (
          <p className="pb-1 text-[13px] leading-relaxed text-muted-foreground">
            Saving toward something? A goal sets part of your balance aside for it.
          </p>
        ) : (
          <div className="-mx-2 flex flex-col">
            {active.length > 0 && (
              <ul className="flex flex-col">
                {active.map((goal) => (
                  <GoalRow key={goal.id} goal={goal} {...rowProps} />
                ))}
              </ul>
            )}
            {completed.length > 0 && (
              <div className={cn(active.length > 0 && "mt-1 border-t border-border pt-1")}>
                <button
                  type="button"
                  onClick={() => setShowCompleted((s) => !s)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-2 text-[12.5px] text-muted-foreground transition-colors active:bg-muted/60"
                >
                  <span>
                    {showCompleted ? "Hide" : "Show"} {completed.length} done
                  </span>
                  <ChevronDown className={cn("size-4 transition-transform", showCompleted && "rotate-180")} />
                </button>
                {showCompleted && (
                  <ul className="flex flex-col">
                    {completed.map((goal) => (
                      <GoalRow key={goal.id} goal={goal} {...rowProps} />
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
