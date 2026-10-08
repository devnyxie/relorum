"use client";

import { PageBar, PageTitle } from "./page-header";
import { useRef, useState } from "react";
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
import { useElementWidth } from "@/lib/use-element-width";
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

// Below this the 7-column grid can't fit named chips (~108px a day), so the
// views switch to their compact form. Measured on the calendar itself, since
// the sidebar takes a different share of the window at every size.
const FULL_GRID_MIN_WIDTH = 760;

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
  const mainRef = useRef<HTMLElement>(null);
  const width = useElementWidth(mainRef);
  const compact = width !== null && width < FULL_GRID_MIN_WIDTH;

  function navigate(dir: -1 | 1) {
    if (view === "year") setCursor(new Date(cursor.getFullYear() + dir, 0, 1));
    else if (view === "week") setCursor(addDays(cursor, dir * 7));
    else setCursor(addMonths(cursor, dir));
  }

  // The compact month view renders its own inline agenda for the selected
  // day, so the floating popover is only for the full grid; the tap still
  // moves the cursor either way.
  function openDayPopover(date: Date, el: HTMLElement) {
    setCursor(date);
    if (!compact) setDayPopover({ date, anchor: el });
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
    <PageTitle className="min-w-0 truncate">{periodLabel(view, cursor)}</PageTitle>
  );

  return (
    <main ref={mainRef} className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      {/* Top bar - three items (nav, title, view switch) don't fit one row
          at phone width, so mobile stacks them into two: controls + view
          switch on top, the title (which can run long, e.g. a week range)
          on its own full-width row underneath. */}
      {isDesktop === false ? (
        <PageBar className="flex-col items-stretch gap-2 px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            {navControls}
            {viewSwitch}
          </div>
          {title}
        </PageBar>
      ) : (
        <PageBar>
          {navControls}
          {title}
          {viewSwitch}
        </PageBar>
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
            compact={compact}
          />
        ) : view === "week" ? (
          <WeekView
            items={items}
            goals={goals}
            cursor={cursor}
            selectedDay={cursor}
            onSelectDay={setCursor}
            onSelectItem={onSelectItem}
            compact={compact}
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
        {filtered ? "Nothing with this tag yet" : "Add your first item"}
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
