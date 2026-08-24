"use client";

import { createContext, useContext, useState } from "react";
import { TODAY } from "./jinsei";
import { useItems } from "./use-items";
import { useCommandPalette } from "@/components/jinsei/command-palette";

export type ViewMode = "week" | "month" | "year";

type AppState = ReturnType<typeof useItems> & {
  cursor: Date;
  setCursor: (d: Date) => void;
  view: ViewMode;
  setView: (v: ViewMode) => void;
  selectedDay: Date | null;
  setSelectedDay: (d: Date | null) => void;
  palette: ReturnType<typeof useCommandPalette>;
};

const AppStateContext = createContext<AppState | null>(null);

// Wraps the whole app so item state (items, selection, category filter),
// the mini-calendar's cursor, the calendar view/day-popover state, and the
// command palette's open state all survive client-side navigation between
// pages instead of resetting on every route change - previously each page
// called useItems()/useCommandPalette() and held view/selectedDay locally.
export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const itemsState = useItems();
  const [cursor, setCursor] = useState<Date>(TODAY);
  const [view, setView] = useState<ViewMode>("month");
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const palette = useCommandPalette();

  return (
    <AppStateContext.Provider
      value={{ ...itemsState, cursor, setCursor, view, setView, selectedDay, setSelectedDay, palette }}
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
