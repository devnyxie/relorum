"use client";

import { useRouter } from "next/navigation";
import { useAppState } from "@/lib/app-state";
import { MainCalendar } from "./main-calendar";

export function CalendarApp() {
  const { items, visibleItems, goals, filter, setAddOpen, view, setView, cursor, setCursor } =
    useAppState();
  const router = useRouter();

  return (
    <MainCalendar
      items={visibleItems}
      goals={goals}
      allCount={items.length}
      view={view}
      setView={setView}
      cursor={cursor}
      setCursor={setCursor}
      filter={filter}
      onSelectItem={(id) => router.push(`/items/${id}`)}
      onAdd={() => setAddOpen(true)}
      hasItems={items.length > 0}
    />
  );
}
