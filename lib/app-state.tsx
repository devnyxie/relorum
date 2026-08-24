"use client";

import { createContext, useContext, useState } from "react";
import { TODAY } from "./jinsei";
import { useItems } from "./use-items";

type AppState = ReturnType<typeof useItems> & {
  cursor: Date;
  setCursor: (d: Date) => void;
};

const AppStateContext = createContext<AppState | null>(null);

// Wraps the whole app so item state (items, selection, category filter) and
// the mini-calendar's cursor survive client-side navigation between pages
// instead of resetting on every route change, since each page previously
// called useItems() independently.
export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const itemsState = useItems();
  const [cursor, setCursor] = useState<Date>(TODAY);

  return (
    <AppStateContext.Provider value={{ ...itemsState, cursor, setCursor }}>
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState(): AppState {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error("useAppState must be used within AppStateProvider");
  return ctx;
}
