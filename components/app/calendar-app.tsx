"use client";

import { useAppState } from "@/lib/app-state";
import { MainCalendar } from "./main-calendar";

export function CalendarApp() {
  const { items, visibleItems, wishes, filter, setAddOpen, view, setView, cursor, setCursor, openItem } =
    useAppState();

  return (
    <MainCalendar
      items={visibleItems}
      wishes={wishes}
      allCount={items.length}
      view={view}
      setView={setView}
      cursor={cursor}
      setCursor={setCursor}
      filter={filter}
      onSelectItem={openItem}
      onAdd={() => setAddOpen(true)}
      hasItems={items.length > 0}
    />
  );
}
