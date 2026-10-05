"use client";

import { type Item, monthName, occurrencesOn, goalContributionsOn } from "@/lib/domain";
import type { Goal } from "@/lib/goals-api";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { DayAgendaList } from "./day-agenda-list";

// Anchored to the clicked day cell; Base UI handles placement, collision
// flipping, focus, Escape and outside-click dismissal. Always mounted and
// driven by `open` (date/anchor stay set from the last open) so it can
// transition out as well as in.
export function DayPopover({
  open,
  date,
  anchor,
  items,
  goals,
  onClose,
  onSelectItem,
}: {
  open: boolean;
  date: Date | null;
  anchor: HTMLElement | null;
  items: Item[];
  goals: Goal[];
  onClose: () => void;
  onSelectItem: (id: string) => void;
}) {
  const count = date ? occurrencesOn(items, date).length + goalContributionsOn(goals, date).length : 0;

  return (
    <Popover open={open && anchor !== null && date !== null} onOpenChange={(o) => !o && onClose()}>
      <PopoverContent
        anchor={anchor}
        className="max-h-[min(26rem,var(--available-height,26rem))] w-72 overflow-y-auto"
        aria-label={date ? `Items on ${monthName(date.getMonth())} ${date.getDate()}` : "Items on this day"}
      >
        {date && (
          <>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-footnote font-medium text-foreground">
                {monthName(date.getMonth())} {date.getDate()}
              </span>
              <span className="text-caption2 text-faint">
                {count} {count === 1 ? "item" : "items"}
              </span>
            </div>
            <DayAgendaList date={date} items={items} goals={goals} onSelectItem={onSelectItem} />
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
