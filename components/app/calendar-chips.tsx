"use client";

import { type Occurrence, TYPE_META, isTentativeOccurrence } from "@/lib/domain";
import type { Goal } from "@/lib/goals-api";
import { useAppState } from "@/lib/app-state";
import { cn } from "@/lib/utils";
import { GoalIcon } from "./goal-icon";
import { ItemIcon } from "./item-icon";

type GoalOccurrence = Pick<Goal, "id" | "name" | "iconKey" | "customIconId">;

const chipClass =
  "flex w-full items-center gap-1.5 rounded-md bg-card py-1 pl-1 pr-1.5 text-left text-caption text-foreground/90 transition-colors hover:bg-raised";

// The thin inset bar that carries the type color.
function ChipBar({ color }: { color: string }) {
  return <span aria-hidden className="my-px w-0.5 shrink-0 self-stretch rounded-full" style={{ backgroundColor: color }} />;
}

// A day-cell chip for a tracked item: type bar, icon, name (may wrap), repeat count.
export function ItemChip({ occurrence, onSelect }: { occurrence: Occurrence; onSelect: (id: string) => void }) {
  const { item, count } = occurrence;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onSelect(item.id);
      }}
      className={cn(chipClass, isTentativeOccurrence(occurrence) && "opacity-60")}
    >
      <ChipBar color={TYPE_META[item.type].colorVar} />
      <ItemIcon item={item} size="xs" />
      <span className="min-w-0 flex-1 line-clamp-2 leading-tight">{item.name}</span>
      {count && <span className="shrink-0 text-faint">×{count}</span>}
    </button>
  );
}

export function GoalChip({ goal }: { goal: GoalOccurrence }) {
  const { openGoalDetail } = useAppState();
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openGoalDetail(goal.id);
      }}
      className={chipClass}
    >
      <ChipBar color="var(--goals)" />
      <GoalIcon iconKey={goal.iconKey} customIconId={goal.customIconId} size="xs" />
      <span className="min-w-0 flex-1 line-clamp-2 leading-tight">{goal.name}</span>
    </button>
  );
}
