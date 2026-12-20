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
  wishContributionsOn,
} from "@/lib/domain";
import type { Wish } from "@/lib/wishes-api";
import { cn } from "@/lib/utils";
import { DayAgendaList } from "./day-agenda-list";
import { DayIconStack, WishChip, ItemChip } from "./calendar-chips";

// Past this, a day shows its first few and a "+N more" that opens the popover.
const MAX_CHIPS_PER_DAY = 6;

export function MonthView({
  items,
  wishes,
  cursor,
  selectedDay,
  onSelectItem,
  onDayClick,
  compact,
}: {
  items: Item[];
  wishes: Wish[];
  cursor: Date;
  selectedDay: Date;
  onSelectItem: (id: string) => void;
  onDayClick: (date: Date, el: HTMLElement) => void;
  compact: boolean;
}) {
  const grid = monthGrid(cursor);

  // A narrow calendar can't fit named chips into a 7-column grid - drop to a
  // compact grid with each day's icons, plus an inline agenda for the
  // selected day below it, like iOS Calendar's month view.
  if (compact) {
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
            const wishOcc = wishContributionsOn(wishes, day);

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
                <DayIconStack occurrences={occ} wishes={wishOcc} />
              </button>
            );
          })}
        </div>

        <div className="border-t border-border p-3">
          <div className="mb-2 text-footnote font-medium text-foreground">
            {monthName(selectedDay.getMonth())} {selectedDay.getDate()}
          </div>
          <DayAgendaList date={selectedDay} items={items} wishes={wishes} onSelectItem={onSelectItem} />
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
          const wishOcc = wishContributionsOn(wishes, day);
          const visible = occ.slice(0, MAX_CHIPS_PER_DAY);
          const visibleWishes = wishOcc.slice(0, Math.max(0, MAX_CHIPS_PER_DAY - visible.length));
          const overflow = occ.length + wishOcc.length - visible.length - visibleWishes.length;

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
                {visibleWishes.map((g) => (
                  <WishChip key={`wish-${g.id}`} wish={g} />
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
