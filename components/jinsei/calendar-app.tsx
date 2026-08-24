"use client";

import { useAppState } from "@/lib/app-state";
import { MainCalendar } from "./main-calendar";

export function CalendarApp() {
  const {
    items,
    visibleItems,
    filter,
    selectItem,
    setAddOpen,
    view,
    setView,
    cursor,
    setCursor,
    selectedDay,
    setSelectedDay,
  } = useAppState();

  return (
    <MainCalendar
      items={visibleItems}
      allCount={items.length}
      view={view}
      setView={setView}
      cursor={cursor}
      setCursor={setCursor}
      selectedDay={selectedDay}
      setSelectedDay={setSelectedDay}
      filter={filter}
      onSelectItem={selectItem}
      onAdd={() => setAddOpen(true)}
      hasItems={items.length > 0}
    />
  );
}
