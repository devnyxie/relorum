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
  TYPE_META,
} from "@/lib/domain";
import type { Goal } from "@/lib/goals-api";
import { cn } from "@/lib/utils";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { DayAgendaList } from "./day-agenda-list";
import { GoalChip, ItemChip } from "./calendar-chips";

// Past this, a day shows its first few and a "+N more" that opens the popover.
const MAX_CHIPS_PER_DAY = 6;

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
    <div className="flex min-h-full flex-col">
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

      {/* Day grid - rows grow with their busiest day instead of cutting it off */}
      <div className="grid flex-1 grid-cols-7 grid-rows-[repeat(6,minmax(7rem,auto))]">
        {grid.map((day, i) => {
          const inMonth = day.getMonth() === cursor.getMonth();
          const isToday = sameDay(day, TODAY);
          const isPast = diffDays(day, TODAY) < 0;
          const isSelected = sameDay(day, selectedDay);
          const occ = occurrencesOn(items, day);
          const goalOcc = goalContributionsOn(goals, day);
          const visible = occ.slice(0, MAX_CHIPS_PER_DAY);
          const visibleGoals = goalOcc.slice(0, Math.max(0, MAX_CHIPS_PER_DAY - visible.length));
          const overflow = occ.length + goalOcc.length - visible.length - visibleGoals.length;

          return (
            <div
              key={day.toISOString()}
              data-day-cell
              className={cn(
                "relative flex flex-col gap-1 border-b border-r border-border px-1.5 pb-1.5 pt-1 transition-colors hover:bg-card/40",
                (i + 1) % 7 === 0 && "border-r-0",
                !inMonth && "opacity-35",
              )}
            >
              <button
                type="button"
                aria-label={`${monthName(day.getMonth())} ${day.getDate()}`}
                onClick={(e) => onDayClick(day, e.currentTarget.parentElement ?? e.currentTarget)}
                className="absolute inset-0"
              />
              <div className="pointer-events-none relative flex items-center px-1 pt-0.5">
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

              <div className="relative flex flex-col gap-1">
                {visible.map((o, idx) => (
                  <ItemChip key={`${o.item.id}-${o.kind}-${idx}`} occurrence={o} onSelect={onSelectItem} />
                ))}
                {visibleGoals.map((g) => (
                  <GoalChip key={`goal-${g.id}`} goal={g} />
                ))}
                {overflow > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDayClick(day, e.currentTarget.closest("[data-day-cell]") ?? e.currentTarget);
                    }}
                    className="self-start rounded px-1.5 py-0.5 text-caption text-muted-foreground transition-colors hover:text-foreground"
                  >
                    +{overflow} more
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
