"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Repeat } from "lucide-react";
import {
  type Item,
  TODAY,
  monthName,
  monthShort,
  addMonths,
  addDays,
  startOfWeek,
} from "@/lib/domain";
import type { ViewMode } from "@/lib/app-state";
import type { Goal } from "@/lib/goals-api";
import { cn } from "@/lib/utils";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { MonthView } from "./month-view";
import { WeekView } from "./week-view";
import { YearView } from "./year-view";
import { DayPopover } from "./day-popover";
import { useRetained } from "@/lib/use-retained";

function weekNumber(d: Date): number {
  const start = startOfWeek(d);
  const jan1 = new Date(start.getFullYear(), 0, 1);
  const firstMon = startOfWeek(jan1);
  return (
    Math.floor((start.getTime() - firstMon.getTime()) / (7 * 86400000)) + 1
  );
}

function periodLabel(view: ViewMode, cursor: Date): string {
  if (view === "year") return `${cursor.getFullYear()}`;
  if (view === "week") {
    const start = startOfWeek(cursor);
    const end = addDays(start, 6);
    const wk = weekNumber(cursor);
    const range =
      start.getMonth() === end.getMonth()
        ? `${monthShort(start.getMonth())} ${start.getDate()}–${end.getDate()}`
        : `${monthShort(start.getMonth())} ${start.getDate()} – ${monthShort(end.getMonth())} ${end.getDate()}`;
    return `Week ${wk} · ${range}`;
  }
  return `${monthName(cursor.getMonth())} ${cursor.getFullYear()}`;
}

const VIEWS: ViewMode[] = ["week", "month", "year"];

export function MainCalendar({
  items,
  goals,
  view,
  setView,
  cursor,
  setCursor,
  filter,
  onSelectItem,
  onAdd,
  hasItems,
}: {
  items: Item[];
  goals: Goal[];
  allCount: number;
  view: ViewMode;
  setView: (v: ViewMode) => void;
  cursor: Date;
  setCursor: (d: Date) => void;
  filter: string | null;
  onSelectItem: (id: string) => void;
  onAdd: () => void;
  hasItems: boolean;
}) {
  const [dayPopover, setDayPopover] = useState<{
    date: Date;
    anchor: HTMLElement;
  } | null>(null);
  const shownDayPopover = useRetained(dayPopover);
  const isDesktop = useIsDesktop();

  function navigate(dir: -1 | 1) {
    if (view === "year") setCursor(new Date(cursor.getFullYear() + dir, 0, 1));
    else if (view === "week") setCursor(addDays(cursor, dir * 7));
    else setCursor(addMonths(cursor, dir));
  }

  // On mobile, MonthView renders its own inline agenda for selectedDay
  // below the grid - a floating popover anchored to a ~50px-wide day cell
  // has nowhere good to go on that width, so it's desktop-only; the tap
  // still needs to move the cursor either way.
  function openDayPopover(date: Date, el: HTMLElement) {
    setCursor(date);
    if (isDesktop !== false) setDayPopover({ date, anchor: el });
  }

  function handleSelectMonth(monthIndex: number) {
    setCursor(new Date(cursor.getFullYear(), monthIndex, 1));
    setView("month");
  }

  const navControls = (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label="Previous"
        onClick={() => navigate(-1)}
        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label="Next"
        onClick={() => navigate(1)}
        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => setCursor(TODAY)}
        className="ml-1 rounded-full border border-border px-3 py-1 text-caption text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
      >
        Today
      </button>
    </div>
  );

  const viewSwitch = (
    <div className="flex shrink-0 items-center rounded-full border border-border p-0.5">
      {VIEWS.map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => setView(v)}
          className={cn(
            "rounded-full px-3 py-1 text-caption capitalize transition-colors",
            view === v
              ? "bg-card text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {v}
        </button>
      ))}
    </div>
  );

  const title = (
    <h1 className="min-w-0 truncate text-headline font-medium tracking-tight text-foreground">
      {periodLabel(view, cursor)}
    </h1>
  );

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      {/* Top bar - three items (nav, title, view switch) don't fit one row
          at phone width, so mobile stacks them into two: controls + view
          switch on top, the title (which can run long, e.g. a week range)
          on its own full-width row underneath. */}
      {isDesktop === false ? (
        <div className="flex shrink-0 flex-col gap-2 border-b border-border bg-surface/80 px-4 py-3 backdrop-blur-xl">
          <div className="flex items-center justify-between gap-2">
            {navControls}
            {viewSwitch}
          </div>
          {title}
        </div>
      ) : (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-surface/80 px-6 py-4 backdrop-blur-xl">
          {navControls}
          {title}
          {viewSwitch}
        </div>
      )}

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-auto">
        {!hasItems ? (
          <EmptyState onAdd={onAdd} filtered={Boolean(filter)} />
        ) : view === "month" ? (
          <MonthView
            items={items}
            goals={goals}
            cursor={cursor}
            selectedDay={cursor}
            onSelectItem={onSelectItem}
            onDayClick={openDayPopover}
          />
        ) : view === "week" ? (
          <WeekView
            items={items}
            goals={goals}
            cursor={cursor}
            selectedDay={cursor}
            onSelectDay={setCursor}
            onSelectItem={onSelectItem}
          />
        ) : (
          <YearView
            items={items}
            cursor={cursor}
            selectedDay={cursor}
            onSelectMonth={handleSelectMonth}
          />
        )}
      </div>

      <DayPopover
        open={dayPopover !== null}
        date={shownDayPopover?.date ?? null}
        anchor={shownDayPopover?.anchor ?? null}
        items={items}
        goals={goals}
        onClose={() => setDayPopover(null)}
        onSelectItem={(id) => {
          setDayPopover(null);
          onSelectItem(id);
        }}
      />
    </main>
  );
}

function EmptyState({
  onAdd,
  filtered,
}: {
  onAdd: () => void;
  filtered: boolean;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-6">
      <span className="flex h-12 w-12 items-center justify-center rounded-full border border-border">
        <Repeat className="h-5 w-5 text-faint" />
      </span>
      <p className="text-callout text-muted-foreground">
        {filtered ? "Nothing in this category yet" : "Add your first item"}
      </p>
      {!filtered && (
        <button
          type="button"
          onClick={onAdd}
          className="rounded-md bg-accent px-4 py-2 text-footnote font-medium text-accent-foreground transition-opacity hover:opacity-90"
        >
          Add item
        </button>
      )}
    </div>
  );
}
