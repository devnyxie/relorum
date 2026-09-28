"use client";

import { ChevronRight } from "lucide-react";
import { formatPrice } from "@/lib/domain";
import { cn } from "@/lib/utils";
import type { Goal } from "@/lib/goals-api";
import { GoalProgressBar } from "./goal-progress-bar";
import { GoalIcon } from "./goal-icon";

// One goal as a row in an inset-grouped list (iOS Settings style): the
// hairline separator lives on the content column, not the <li>, so it
// starts after the icon instead of running edge to edge, and the first
// row has none - the card's own edge is the only outer line. A tap opens
// the goal's own detail sheet (goal-detail-sheet.tsx) - Deposit/Edit/Mark
// done/Delete all live there now, not in a toolbar this row used to expand
// into in place (that read as a second, ad hoc management surface rather
// than the row just being a row).
export function GoalRow({
  goal,
  currency,
  detailed,
  onOpen,
}: {
  goal: Goal;
  currency: string;
  detailed: boolean;
  onOpen: (id: string) => void;
}) {
  const progress = parseFloat(goal.progress);
  const target = goal.target != null ? parseFloat(goal.target) : null;
  const caption = detailed && !goal.completed && goal.suggestedMonthlyPace
    ? `${formatPrice(parseFloat(goal.suggestedMonthlyPace), currency)} a month to hit your date`
    : null;

  return (
    <li className="group/row flex gap-3 pl-4">
      <GoalIcon
        iconKey={goal.iconKey}
        customIconId={goal.customIconId}
        size="md"
        className={cn("mt-3", goal.completed && "opacity-50")}
      />
      <button
        type="button"
        onClick={() => onOpen(goal.id)}
        className="group/open flex min-w-0 flex-1 items-center gap-2 border-t border-border py-3 pr-4 text-left outline-none group-first/row:border-t-0 focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="flex items-baseline justify-between gap-3">
            <span
              className={cn(
                "truncate text-[14px]",
                goal.completed ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {goal.name}
            </span>
            <span className="shrink-0 text-[13px] tabular-nums text-muted-foreground">
              <span className={goal.completed ? undefined : "text-foreground"}>
                {formatPrice(progress, currency)}
              </span>
              {target != null && ` of ${formatPrice(target, currency)}`}
            </span>
          </span>
          {target != null && !goal.completed && (
            <GoalProgressBar progress={progress} target={target} />
          )}
          {caption && <span className="text-[12px] text-muted-foreground">{caption}</span>}
        </div>
        <ChevronRight className="size-4 shrink-0 text-faint transition-transform duration-150 group-hover/open:translate-x-0.5 group-focus-visible/open:translate-x-0.5" />
      </button>
    </li>
  );
}
