"use client";

import { ApproxPrimary } from "./approx-primary";
import { formatWholePrice } from "@/lib/domain";
import { goalPaceCaption } from "@/lib/goal-pace";
import type { Goal } from "@/lib/goals-api";
import { cn } from "@/lib/utils";
import { GoalIcon } from "./goal-icon";
import { GoalProgressBar } from "./goal-progress-bar";
import { goalSegments } from "./goal-holdings";
import { useAppState } from "@/lib/app-state";

// One goal in the Goals card: icon, name with its percentage, a progress bar
// and the amounts, plus (in the detailed variant) how it's being funded. Bars
// rather than rings so goals can be compared down the list. The whole row
// opens the goal's sheet (goal-detail-sheet.tsx), where everything editable
// lives. Amounts are whole units here; exact ones are in the sheet.
export function GoalRow({ goal, detailed, onOpen }: { goal: Goal; detailed: boolean; onOpen: (id: string) => void }) {
  const { currency } = goal;
  const { accounts } = useAppState();
  const progress = parseFloat(goal.progress);
  const target = goal.target != null ? parseFloat(goal.target) : null;
  const pct = target ? Math.min(100, Math.round((progress / target) * 100)) : null;
  const caption = detailed ? goalPaceCaption(goal, accounts) : null;

  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(goal.id)}
        className="flex w-full items-start gap-3 rounded-xl px-2 py-3 text-left outline-none transition-colors active:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <GoalIcon
          iconKey={goal.iconKey}
          customIconId={goal.customIconId}
          size="md"
          className={cn(goal.completed && "opacity-50")}
        />
        <div className={cn("flex min-w-0 flex-1 flex-col gap-1.5", goal.completed && "opacity-60")}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-subhead text-foreground">{goal.name}</span>
            <span className="shrink-0 text-footnote tabular-nums text-muted-foreground">
              {goal.completed ? "Done" : pct != null && `${pct}%`}
            </span>
          </div>
          {target != null && (
            <GoalProgressBar
              progress={goal.completed ? target : progress}
              target={target}
              segments={goal.completed ? undefined : goalSegments(goal, accounts)}
              className="h-1.5 w-full"
            />
          )}
          <span className="text-footnote tabular-nums text-muted-foreground">
            {formatWholePrice(progress, currency)}
            {target != null && ` of ${formatWholePrice(target, currency)}`}
            <ApproxPrimary amount={progress} currency={currency} rate={goal.primaryRate} className="ml-2" />
          </span>
          {caption && <span className="text-caption leading-snug text-muted-foreground">{caption}</span>}
        </div>
      </button>
    </li>
  );
}
