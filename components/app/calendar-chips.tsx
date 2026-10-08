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

const STACK_MAX = 2;

// What a compact day cell shows: the first couple of item and goal icons,
// overlapped, and "+N" for the rest. Icons are recognisable at a glance where
// a coloured dot only says "something".
export function DayIconStack({ occurrences, goals }: { occurrences: Occurrence[]; goals: GoalOccurrence[] }) {
  const total = occurrences.length + goals.length;
  if (total === 0) return <span aria-hidden className="h-5" />;

  const shownItems = occurrences.slice(0, STACK_MAX);
  const shownGoals = goals.slice(0, STACK_MAX - shownItems.length);
  const rest = total - shownItems.length - shownGoals.length;

  return (
    <span aria-hidden className="flex h-5 items-center">
      <span className="flex -space-x-1.5">
        {shownItems.map((o, i) => (
          <span
            key={`${o.item.id}-${i}`}
            className={cn("rounded-md bg-background ring-2 ring-background", isTentativeOccurrence(o) && "opacity-60")}
          >
            <ItemIcon item={o.item} size="xs" />
          </span>
        ))}
        {shownGoals.map((g) => (
          <span key={g.id} className="rounded-md bg-background ring-2 ring-background">
            <GoalIcon iconKey={g.iconKey} customIconId={g.customIconId} size="xs" />
          </span>
        ))}
      </span>
      {rest > 0 && <span className="ml-0.5 text-caption2 leading-none text-muted-foreground">+{rest}</span>}
    </span>
  );
}
