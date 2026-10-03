"use client";

import {
  type Item,
  TODAY,
  WEEKDAYS,
  monthGrid,
  monthName,
  sameDay,
  diffDays,
  occurrencesOn,
  goalContributionsOn,
  isTentativeOccurrence,
  TYPE_META,
} from "@/lib/domain";
import type { Goal } from "@/lib/goals-api";
import { cn } from "@/lib/utils";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { DayAgendaList } from "./day-agenda-list";

export function MonthView({
  items,
  goals,
  cursor,
  selectedDay,
  onSelectItem,
  onDayClick,
}: {
  items: Item[];
  goals: Goal[];
  cursor: Date;
  selectedDay: Date;
  onSelectItem: (id: string) => void;
  onDayClick: (date: Date, el: HTMLElement) => void;
}) {
  const grid = monthGrid(cursor);
  const isDesktop = useIsDesktop();

  // Narrow viewports can't fit event chips into a 7-column grid (cells
  // shrink to ~55px) - drop to a compact grid with just a due-count dot per
  // day, matching iOS Calendar's own month view, plus an inline agenda for
  // the selected day below it instead of the desktop grid's per-cell chips.
  if (isDesktop === false) {
    return (
      <div className="flex flex-col">
        <div className="grid grid-cols-7 border-b border-border">
          {WEEKDAYS.map((d) => (
            <div
              key={d}
              className="py-2 text-center text-caption2 font-medium uppercase tracking-wider text-faint"
            >
              {d[0]}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {grid.map((day, i) => {
            const inMonth = day.getMonth() === cursor.getMonth();
            const isToday = sameDay(day, TODAY);
            const isSelected = sameDay(day, selectedDay);
            const occ = occurrencesOn(items, day);
            const goalOcc = goalContributionsOn(goals, day);

            return (
              <button
                type="button"
                key={day.toISOString()}
                onClick={(e) => onDayClick(day, e.currentTarget)}
                className={cn(
                  "flex flex-col items-center gap-1 border-b border-border py-2 transition-colors",
                  (i + 1) % 7 !== 0 && "border-r",
                  !inMonth && "opacity-35",
                  "hover:bg-card/40",
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-full text-footnote tabular-nums",
                    isToday && "bg-accent text-accent-foreground",
                    !isToday && isSelected && "border-2 border-accent text-foreground",
                    !isToday && !isSelected && "text-foreground",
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
                  {goalOcc.length > 0 && (
                    <span className="h-1 w-1 rounded-full" style={{ backgroundColor: "var(--goals)" }} />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="border-t border-border p-3">
          <div className="mb-2 text-footnote font-medium text-foreground">
            {monthName(selectedDay.getMonth())} {selectedDay.getDate()}
          </div>
          <DayAgendaList date={selectedDay} items={items} goals={goals} onSelectItem={onSelectItem} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* Weekday header */}
      <div className="grid grid-cols-7 border-b border-border">
        {WEEKDAYS.map((d) => (
          <div
            key={d}
            className="px-3 py-2 text-caption2 font-medium uppercase tracking-wider text-faint"
          >
            {d}
          </div>
        ))}
      </div>

      {/* Day grid */}
      <div className="grid flex-1 grid-cols-7 grid-rows-6">
        {grid.map((day, i) => {
          const inMonth = day.getMonth() === cursor.getMonth();
          const isToday = sameDay(day, TODAY);
          const isPast = diffDays(day, TODAY) < 0;
          const isSelected = sameDay(day, selectedDay);
          const occ = occurrencesOn(items, day);
          const goalOcc = goalContributionsOn(goals, day);
          const visible = occ.slice(0, 3);
          const visibleGoals = goalOcc.slice(0, Math.max(0, 3 - visible.length));
          const overflow = occ.length + goalOcc.length - visible.length - visibleGoals.length;

          return (
            <button
              type="button"
              key={day.toISOString()}
              onClick={(e) => onDayClick(day, e.currentTarget)}
              className={cn(
                "flex min-h-[90px] flex-col gap-1 border-b border-r border-border px-1.5 pb-1.5 pt-1 text-left transition-colors",
                (i + 1) % 7 === 0 && "border-r-0",
                !inMonth && "opacity-35",
                "hover:bg-card/40",
              )}
            >
              <div className="flex items-center px-1 pt-0.5">
                <span
                  className={cn(
                    "flex h-5 w-5 items-center justify-center rounded-full text-caption tabular-nums",
                    isToday && "bg-accent text-accent-foreground",
                    !isToday && isSelected && "border-2 border-accent text-foreground",
                    !isToday && !isSelected && isPast && inMonth && "text-muted-foreground",
                    !isToday && !isSelected && !isPast && inMonth && "text-foreground",
                    !isToday && !isSelected && !inMonth && "text-muted-foreground",
                  )}
                >
                  {day.getDate()}
                </span>
              </div>

              <div className="flex flex-col gap-0.5">
                {visible.map((o, idx) => (
                  <span
                    key={`${o.item.id}-${o.kind}-${idx}`}
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectItem(o.item.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.stopPropagation();
                        onSelectItem(o.item.id);
                      }
                    }}
                    className={cn(
                      "flex gap-1 truncate rounded-[3px] bg-card py-0.5 px-1 text-caption text-foreground/90 transition-all hover:brightness-125",
                      isTentativeOccurrence(o) && "opacity-60",
                    )}
                  >
                    <div
                      className="h-full w-1 rounded shrink-0"
                      style={{
                        backgroundColor: TYPE_META[o.item.type].colorVar,
                      }}
                    />
                    <span className="min-w-0 truncate">{o.item.name}</span>
                    {o.count && (
                      <span className="shrink-0 text-faint">×{o.count}</span>
                    )}
                  </span>
                ))}
                {visibleGoals.map((g) => (
                  <span
                    key={`goal-${g.id}`}
                    className="flex gap-1 truncate rounded-[3px] bg-card py-0.5 px-1 text-caption text-foreground/90"
                  >
                    <div className="h-full w-1 shrink-0 rounded" style={{ backgroundColor: "var(--goals)" }} />
                    <span className="min-w-0 truncate">{g.name}</span>
                  </span>
                ))}
                {overflow > 0 && (
                  <span className="pl-1.5 text-caption2 text-faint">
                    +{overflow} more
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
