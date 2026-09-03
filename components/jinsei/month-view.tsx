"use client";

import {
  type Item,
  TODAY,
  WEEKDAYS,
  monthGrid,
  sameDay,
  diffDays,
  occurrencesOn,
  isTentativeOccurrence,
  TYPE_META,
} from "@/lib/jinsei";
import { cn } from "@/lib/utils";

export function MonthView({
  items,
  cursor,
  selectedDay,
  onSelectItem,
  onDayClick,
}: {
  items: Item[];
  cursor: Date;
  selectedDay: Date;
  onSelectItem: (id: string) => void;
  onDayClick: (date: Date, el: HTMLElement) => void;
}) {
  const grid = monthGrid(cursor);

  return (
    <div className="flex h-full flex-col">
      {/* Weekday header */}
      <div className="grid grid-cols-7 border-b border-border">
        {WEEKDAYS.map((d) => (
          <div
            key={d}
            className="px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-faint"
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
          const visible = occ.slice(0, 3);
          const overflow = occ.length - visible.length;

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
                    "flex h-5 w-5 items-center justify-center rounded-full text-[12px] tabular-nums",
                    isToday && "bg-accent text-accent-foreground",
                    !isToday && isSelected && "bg-card text-foreground",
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
                      "flex gap-1 truncate rounded-[3px] bg-card py-0.5 px-1 text-[12px] text-foreground/90 transition-all hover:brightness-125",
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
                {overflow > 0 && (
                  <span className="pl-1.5 text-[11px] text-faint">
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
