"use client";

import {
  type Item,
  TODAY,
  WEEKDAYS,
  startOfWeek,
  addDays,
  sameDay,
  occurrencesOn,
  isTentativeOccurrence,
  TYPE_META,
} from "@/lib/domain";
import { cn } from "@/lib/utils";

export function WeekView({
  items,
  cursor,
  selectedDay,
  onSelectDay,
  onSelectItem,
}: {
  items: Item[];
  cursor: Date;
  selectedDay: Date;
  onSelectDay: (d: Date) => void;
  onSelectItem: (id: string) => void;
}) {
  const start = startOfWeek(cursor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));

  return (
    <div className="grid h-full grid-cols-7">
      {days.map((day, i) => {
        const isToday = sameDay(day, TODAY);
        const isSelected = sameDay(day, selectedDay);
        const occ = occurrencesOn(items, day);
        return (
          <div
            key={day.toISOString()}
            className={cn(
              "flex min-h-0 flex-col border-r border-border last:border-r-0",
              isToday && "bg-accent/5",
            )}
          >
            <div className="sticky top-0 flex flex-col items-center gap-1 border-b border-border bg-background/80 py-3 backdrop-blur">
              <span className="text-[11px] font-medium uppercase tracking-wider text-faint">
                {WEEKDAYS[i]}
              </span>
              <button
                type="button"
                onClick={() => onSelectDay(day)}
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded-full text-[14px] tabular-nums transition-colors",
                  isToday
                    ? "bg-accent text-accent-foreground"
                    : isSelected
                      ? "bg-card text-foreground"
                      : "text-foreground hover:bg-card",
                )}
              >
                {day.getDate()}
              </button>
            </div>

            <div className="flex flex-col gap-2 p-2">
              {occ.map((o, idx) => (
                <button
                  type="button"
                  key={`${o.item.id}-${o.kind}-${idx}`}
                  onClick={() => onSelectItem(o.item.id)}
                  className={cn(
                    "flex gap-2 rounded-md bg-card px-2 py-2 text-left transition-all hover:brightness-125",
                    isTentativeOccurrence(o) && "opacity-60",
                  )}
                >
                  <div
                    className="h-full w-1 rounded shrink-0"
                    style={{
                      backgroundColor: TYPE_META[o.item.type].colorVar,
                    }}
                  ></div>
                  <div className="flex flex-col grow gap-1">
                    <span className="flex items-baseline gap-1 text-[13px] text-foreground w-full">
                      <span className="truncate">{o.item.name}</span>
                      {o.count && (
                        <span className="shrink-0 text-[11px] text-faint">×{o.count}</span>
                      )}
                    </span>
                    <span
                      className={cn(
                        "text-[11px] capitalize",
                        TYPE_META[o.item.type].textClass,
                      )}
                    >
                      {o.kind === "predicted"
                        ? `${TYPE_META[o.item.type].label}`
                        : TYPE_META[o.item.type].label}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
