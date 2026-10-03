"use client";

import { ChevronRight } from "lucide-react";
import { formatWholePrice } from "@/lib/domain";
import { goalPaceCaption } from "@/lib/goal-pace";
import type { Goal } from "@/lib/goals-api";
import { cn } from "@/lib/utils";
import { GoalIcon } from "./goal-icon";
import { GoalProgressRing } from "./goal-progress-ring";

// One goal in the Goals card: its icon inside its progress ring, name and
// amounts, and (in the detailed variant) how it's being funded. The whole
// row opens the goal's sheet (goal-detail-sheet.tsx), where everything
// editable lives. Amounts are whole units here; exact ones are in the sheet.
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
  const pct = target ? Math.min(100, Math.round((progress / target) * 100)) : null;
  const caption = detailed ? goalPaceCaption(goal, currency) : null;

  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(goal.id)}
        className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left outline-none transition-colors active:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <GoalProgressRing pct={goal.completed ? 100 : pct}>
          <GoalIcon
            iconKey={goal.iconKey}
            customIconId={goal.customIconId}
            size="sm"
            bare
            className={cn(goal.completed && "opacity-50")}
          />
        </GoalProgressRing>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={cn("truncate text-subhead", goal.completed ? "text-muted-foreground" : "text-foreground")}>
            {goal.name}
          </span>
          <span className="text-caption tabular-nums text-muted-foreground">
            {formatWholePrice(progress, currency)}
            {target != null && ` of ${formatWholePrice(target, currency)}`}
          </span>
          {caption && <span className="text-caption leading-snug text-muted-foreground">{caption}</span>}
        </div>
        <span className="flex shrink-0 items-center gap-1">
          {goal.completed ? (
            <span className="text-footnote text-muted-foreground">Done</span>
          ) : (
            pct != null && <span className="text-footnote font-medium tabular-nums text-muted-foreground">{pct}%</span>
          )}
          <ChevronRight className="size-4 text-faint" />
        </span>
      </button>
    </li>
  );
}
