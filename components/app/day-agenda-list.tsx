import { type Item, occurrencesOn, goalContributionsOn, EVENT_LABELS } from "@/lib/domain";
import { useAppState } from "@/lib/app-state";
import { ItemIcon } from "./item-icon";
import type { Goal } from "@/lib/goals-api";
import { GoalIcon } from "./goal-icon";

// The row list of a single day's occurrences - shared by DayPopover
// (desktop, floating), and the mobile month/week views' inline agenda
// panel, instead of three copies of the same button/dot/label markup.
// goals defaults to [] so every existing call site (there were several
// before goal contributions existed) keeps working unchanged.
export function DayAgendaList({
  date,
  items,
  goals = [],
  onSelectItem,
  emptyLabel = "Nothing due",
}: {
  date: Date;
  items: Item[];
  goals?: Goal[];
  onSelectItem: (id: string) => void;
  emptyLabel?: string;
}) {
  const { openGoalDetail } = useAppState();
  const occ = occurrencesOn(items, date);
  const goalOcc = goalContributionsOn(goals, date);

  if (occ.length === 0 && goalOcc.length === 0) {
    return <p className="py-3 text-center text-caption text-faint">{emptyLabel}</p>;
  }

  return (
    <ul className="flex flex-col gap-0.5">
      {occ.map((o, idx) => (
        <li key={`${o.item.id}-${idx}`}>
          <button
            type="button"
            onClick={() => onSelectItem(o.item.id)}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-raised"
          >
            <ItemIcon item={o.item} size="sm" />
            <span className="flex-1 truncate text-footnote text-foreground">
              {o.item.name}
              {o.count && <span className="text-faint"> ×{o.count}</span>}
            </span>
            <span className="shrink-0 text-caption2 text-muted-foreground">
              {o.kind === "predicted" ? "due" : EVENT_LABELS[o.event!.kind]}
            </span>
          </button>
        </li>
      ))}
      {goalOcc.map((g) => (
        <li key={`goal-${g.id}`}>
          <button
            type="button"
            onClick={() => openGoalDetail(g.id)}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-raised"
          >
            <GoalIcon iconKey={g.iconKey} customIconId={g.customIconId} size="sm" />
            <span className="flex-1 truncate text-footnote text-foreground">{g.name}</span>
            <span className="shrink-0 text-caption2 text-muted-foreground">auto-save</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
