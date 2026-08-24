"use client";

import { useCallback, useState } from "react";
import { TODAY } from "@/lib/jinsei";
import { useItems } from "@/lib/use-items";
import { Sidebar } from "./sidebar";
import { MainCalendar } from "./main-calendar";
import { DetailPanel } from "./detail-panel";
import { AddItemModal } from "./add-item-modal";
import { CommandPalette, useCommandPalette } from "./command-palette";

export type ViewMode = "week" | "month" | "year";

export function CalendarApp() {
  const {
    items,
    visibleItems,
    selectedItem,
    selectedId,
    setSelectedId,
    selectItem,
    filter,
    setFilter,
    addOpen,
    setAddOpen,
    logReplacement,
    addItem,
  } = useItems();
  const palette = useCommandPalette();

  const [view, setView] = useState<ViewMode>("month");
  const [cursor, setCursor] = useState<Date>(TODAY);
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);

  const jumpToDay = useCallback((d: Date) => {
    setCursor(d);
    setSelectedDay(d);
  }, []);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <Sidebar
        items={items}
        cursor={cursor}
        filter={filter}
        currentPage="calendar"
        onSelectDay={jumpToDay}
        selectedId={selectedId}
        onSelectItem={selectItem}
        onFilter={setFilter}
        onAdd={() => setAddOpen(true)}
        onOpenPalette={() => palette.setOpen(true)}
      />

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

      {selectedItem && (
        <DetailPanel
          item={selectedItem}
          onClose={() => setSelectedId(null)}
          onLog={() => logReplacement(selectedItem.id)}
        />
      )}

      {addOpen && (
        <AddItemModal onClose={() => setAddOpen(false)} onSave={addItem} />
      )}

      <CommandPalette
        items={items}
        open={palette.open}
        onOpenChange={palette.setOpen}
        onSelectItem={selectItem}
        onAdd={() => setAddOpen(true)}
      />
    </div>
  );
}
