"use client";

import { createContext, useContext, useState } from "react";
import { TODAY } from "./domain";
import { useItems } from "./use-items";
import { useGoals } from "./use-goals";
import { useExpensesSummary } from "./use-expenses-summary";
import { useCommandPalette } from "@/components/app/command-palette";

export type ViewMode = "week" | "month" | "year";

type AppState = ReturnType<typeof useItems> &
  ReturnType<typeof useGoals> &
  ReturnType<typeof useExpensesSummary> & {
    cursor: Date;
    setCursor: (d: Date) => void;
    view: ViewMode;
    setView: (v: ViewMode) => void;
    palette: ReturnType<typeof useCommandPalette>;
  };

const AppStateContext = createContext<AppState | null>(null);

// Wraps the whole app so item state (items, selection, category filter),
// the calendar's cursor (the single source of truth for "the selected
// day", shared by both the mini-calendar and the main calendar grid), the
// calendar view, and the command palette's open state all survive
// client-side navigation between pages instead of resetting on every
// route change - previously each page called useItems()/useCommandPalette()
// and held view locally.
//
// There used to also be a separate `selectedDay` here, added when the
// mini-calendar first went cross-page: it tracked the main calendar's
// day-popover target independently of `cursor`, which meant the two
// calendars could disagree about which day was selected (clicking a day
// in the main grid moved `selectedDay` but not `cursor`, and vice versa).
// Removed in favor of `cursor` alone - the day-popover's own open/closed
// state and anchor position are local UI state in main-calendar.tsx, kept
// separate from "which day is selected."
export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const itemsState = useItems();
  const goalsState = useGoals();
  const expensesSummaryState = useExpensesSummary(goalsState.goals);
  const [cursor, setCursor] = useState<Date>(TODAY);
  const [view, setView] = useState<ViewMode>("month");
  const palette = useCommandPalette();

  return (
    <AppStateContext.Provider
      value={{
        ...itemsState,
        ...goalsState,
        ...expensesSummaryState,
        cursor,
        setCursor,
        view,
        setView,
        palette,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState(): AppState {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error("useAppState must be used within AppStateProvider");
  return ctx;
}
