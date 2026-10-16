"use client";

import { useState, type ComponentProps } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import type { MonthCaptionProps } from "react-day-picker";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";

type CalendarProps = ComponentProps<typeof Calendar>;

const monthIndex = (d: Date) => d.getFullYear() * 12 + d.getMonth();

// The shadcn Calendar with its "October 2026" heading as a button: it swaps
// the days for a month grid with year arrows, so a date months or years out
// is a couple of clicks instead of paging a month at a time.
export function JumpCalendar(props: CalendarProps) {
  const [month, setMonth] = useState<Date>(props.defaultMonth ?? props.startMonth ?? new Date());
  const [picking, setPicking] = useState(false);

  return (
    <div className="relative">
      <Calendar
        {...props}
        month={month}
        onMonthChange={setMonth}
        components={{
          MonthCaption: ({ calendarMonth, displayIndex: _, ...rest }: MonthCaptionProps) => (
            <div {...rest}>
              <button
                type="button"
                onClick={() => setPicking(true)}
                aria-label="Choose month and year"
                className="flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium outline-none transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring"
              >
                {calendarMonth.date.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
                <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
              </button>
            </div>
          ),
        }}
      />
      {picking && (
        <MonthGrid
          month={month}
          startMonth={props.startMonth}
          endMonth={props.endMonth}
          onPick={(picked) => {
            setMonth(picked);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}

function MonthGrid({
  month,
  startMonth,
  endMonth,
  onPick,
  onClose,
}: {
  month: Date;
  startMonth?: Date;
  endMonth?: Date;
  onPick: (month: Date) => void;
  onClose: () => void;
}) {
  const [year, setYear] = useState(month.getFullYear());
  const inRange = (y: number, m: number) => {
    const i = y * 12 + m;
    return (!startMonth || i >= monthIndex(startMonth)) && (!endMonth || i <= monthIndex(endMonth));
  };
  const canStep = (dir: -1 | 1) => Array.from({ length: 12 }, (_, m) => inRange(year + dir, m)).some(Boolean);

  const yearButton = "flex size-7 items-center justify-center rounded-md outline-none hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40";
  return (
    <div
      className="absolute inset-0 z-20 flex flex-col gap-2 bg-popover p-2"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          // Back to the days, not out of the popover.
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="flex items-center justify-between">
        <button type="button" aria-label="Previous year" disabled={!canStep(-1)} onClick={() => setYear(year - 1)} className={yearButton}>
          <ChevronLeft className="size-4" />
        </button>
        <span className="text-sm font-medium tabular-nums">{year}</span>
        <button type="button" aria-label="Next year" disabled={!canStep(1)} onClick={() => setYear(year + 1)} className={yearButton}>
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid flex-1 grid-cols-3 gap-1">
        {Array.from({ length: 12 }, (_, m) => {
          const current = year === month.getFullYear() && m === month.getMonth();
          return (
            <button
              key={m}
              type="button"
              autoFocus={current}
              disabled={!inRange(year, m)}
              onClick={() => onPick(new Date(year, m, 1))}
              className={cn(
                "rounded-md text-sm outline-none transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40",
                current && "bg-accent text-accent-foreground hover:bg-accent",
              )}
            >
              {new Date(year, m, 1).toLocaleDateString(undefined, { month: "short" })}
            </button>
          );
        })}
      </div>
    </div>
  );
}
