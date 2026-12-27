"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { TODAY } from "./domain";
import { useItems } from "./use-items";
import { useWishes } from "./use-wishes";
import { useTags } from "./use-tags";
import { useMoney } from "./use-money";
import { useBankPayees } from "./use-bank-payees";
import { useBankStatus } from "./use-bank-status";
import { useAccounts } from "./use-accounts";
import { useCommandPalette } from "@/components/app/command-palette";

export type ViewMode = "week" | "month" | "year";

type AppState = ReturnType<typeof useItems> &
  ReturnType<typeof useTags> &
  ReturnType<typeof useWishes> &
  ReturnType<typeof useMoney> &
  ReturnType<typeof useBankStatus> &
  ReturnType<typeof useBankPayees> &
  ReturnType<typeof useAccounts> & {
    cursor: Date;
    setCursor: (d: Date) => void;
    view: ViewMode;
    setView: (v: ViewMode) => void;
    palette: ReturnType<typeof useCommandPalette>;
    // An uploaded icon was deleted: items and wishes using it fall back to automatic.
    forgetCustomIcon: (id: string) => void;
  };

const AppStateContext = createContext<AppState | null>(null);

// Wraps the whole app so item state (items, selection, tag filter),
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
  const tagsState = useTags({ onUpdated: itemsState.applyTagUpdate, onDeleted: itemsState.applyTagDelete });
  const { setTags: setItemTagsOnly } = itemsState;
  const { rememberTags } = tagsState;
  // Tagging an item can create tags on the server; the tag list learns them here.
  const setTags = useCallback(
    async (id: string, input: { tagIds: string[]; newTags?: string[] }) => {
      const updated = await setItemTagsOnly(id, input);
      if (updated) rememberTags(updated.tags);
      return updated;
    },
    [setItemTagsOnly, rememberTags],
  );
  const wishesState = useWishes();
  const { applyCustomIconDelete: forgetIconOnItems } = itemsState;
  const { applyCustomIconDeleteToWishes: forgetIconOnWishes } = wishesState;
  const forgetCustomIcon = useCallback(
    (id: string) => {
      forgetIconOnItems(id);
      forgetIconOnWishes(id);
    },
    [forgetIconOnItems, forgetIconOnWishes],
  );
  const moneyState = useMoney(wishesState.wishes);
  const { refreshMoney } = moneyState;
  const { refreshItems } = itemsState;
  const { refreshPurchases } = wishesState;
  const onAccountsChanged = useCallback(() => {
    refreshMoney();
    refreshPurchases();
  }, [refreshMoney, refreshPurchases]);
  const accountsState = useAccounts({ onChanged: onAccountsChanged });
  const { refreshAccounts } = accountsState;
  // A sync brings new transactions, balances and charges for items.
  const onBankSynced = useCallback(() => {
    refreshMoney();
    refreshItems();
    refreshAccounts();
    refreshPurchases();
  }, [refreshMoney, refreshItems, refreshAccounts, refreshPurchases]);
  const bankState = useBankStatus({ onSynced: onBankSynced });
  const bankPayeesState = useBankPayees(itemsState.items);
  // Connecting a bank adds accounts; a wish's money moves what's set aside.
  const { bankConnections } = bankState;
  const { wishes } = wishesState;
  useEffect(() => {
    refreshAccounts();
  }, [bankConnections, wishes, refreshAccounts]);
  const [cursor, setCursor] = useState<Date>(TODAY);
  const [view, setView] = useState<ViewMode>("month");
  const palette = useCommandPalette();

  return (
    <AppStateContext.Provider
      value={{
        ...itemsState,
        ...tagsState,
        setTags,
        ...wishesState,
        forgetCustomIcon,
        ...moneyState,
        ...bankState,
        ...bankPayeesState,
        ...accountsState,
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
