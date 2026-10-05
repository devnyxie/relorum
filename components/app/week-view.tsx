"use client";

import {
  type Item,
  TODAY,
  WEEKDAYS,
  startOfWeek,
  addDays,
  sameDay,
  occurrencesOn,
  goalContributionsOn,
  monthName,
  TYPE_META,
} from "@/lib/domain";
import { cn } from "@/lib/utils";
import { useIsDesktop } from "@/lib/use-is-desktop";
import type { Goal } from "@/lib/goals-api";
import { DayAgendaList } from "./day-agenda-list";
import { GoalChip, ItemChip } from "./calendar-chips";

export function WeekView({
  items,
  goals,
  cursor,
  selectedDay,
  onSelectDay,
  onSelectItem,
}: {
  items: Item[];
  goals: Goal[];
  cursor: Date;
  selectedDay: Date;
  onSelectDay: (d: Date) => void;
  onSelectItem: (id: string) => void;
}) {
  const start = startOfWeek(cursor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const isDesktop = useIsDesktop();

  // Seven parallel columns don't fit a phone width - a day-selector strip
  // plus a single day's agenda below reuses the same days/occurrencesOn
  // data as the desktop grid, just presented one day at a time.
  if (isDesktop === false) {
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-1 border-b border-border px-2 py-3">
          {days.map((day, i) => {
            const isToday = sameDay(day, TODAY);
            const isSelected = sameDay(day, selectedDay);
            const occ = occurrencesOn(items, day);
            return (
              <button
                type="button"
                key={day.toISOString()}
                onClick={() => onSelectDay(day)}
                className="flex flex-1 flex-col items-center gap-1"
              >
                <span className="text-caption2 font-medium uppercase tracking-wider text-faint">
                  {WEEKDAYS[i][0]}
                </span>
                <span
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-full text-footnote tabular-nums transition-colors",
                    isToday
                      ? "bg-accent text-accent-foreground"
                      : isSelected
                        ? "border-2 border-accent text-foreground"
                        : "text-foreground hover:bg-card",
                  )}
                >
                  {day.getDate()}
                </span>
                <span className="flex h-1 items-center gap-0.5">
                  {occ.slice(0, 3).map((o, idx) => (
                    <span
                      key={idx}
                      className="h-1 w-1 rounded-full"
                      style={{ backgroundColor: TYPE_META[o.item.type].colorVar }}
                    />
                  ))}
                </span>
              </button>
            );
          })}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <div className="mb-2 text-footnote font-medium text-foreground">
            {monthName(selectedDay.getMonth())} {selectedDay.getDate()}
          </div>
          <DayAgendaList date={selectedDay} items={items} goals={goals} onSelectItem={onSelectItem} />
        </div>
      </div>
    );
  }

  return (
    <div className="grid h-full grid-cols-7">
      {days.map((day, i) => {
        const isToday = sameDay(day, TODAY);
        const isSelected = sameDay(day, selectedDay);
        const occ = occurrencesOn(items, day);
        const goalOcc = goalContributionsOn(goals, day);
        return (
          <div
            key={day.toISOString()}
            className={cn(
              "flex min-h-0 flex-col border-r border-border last:border-r-0",
              isToday && "bg-accent/5",
            )}
          >
            <div className="sticky top-0 flex flex-col items-center gap-1 border-b border-border bg-background/80 py-3 backdrop-blur">
              <span className="text-caption2 font-medium uppercase tracking-wider text-faint">
                {WEEKDAYS[i]}
              </span>
              <button
                type="button"
                onClick={() => onSelectDay(day)}
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-full text-callout tabular-nums transition-colors",
                  isToday
                    ? "bg-accent text-accent-foreground"
                    : isSelected
                      ? "border-2 border-accent text-foreground"
                      : "text-foreground hover:bg-card",
                )}
              >
                {day.getDate()}
              </button>
            </div>

            <div className="flex flex-col gap-1.5 p-2">
              {occ.map((o, idx) => (
                <ItemChip key={`${o.item.id}-${o.kind}-${idx}`} occurrence={o} onSelect={onSelectItem} />
              ))}
              {goalOcc.map((g) => (
                <GoalChip key={`goal-${g.id}`} goal={g} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
