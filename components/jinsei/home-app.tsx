"use client";

import { useRouter } from "next/navigation";
import { useAppState } from "@/lib/app-state";
import { Sidebar } from "./sidebar";
import { HomeDashboard } from "./home-dashboard";
import { DetailPanel } from "./detail-panel";
import { AddItemModal } from "./add-item-modal";
import { CommandPalette, useCommandPalette } from "./command-palette";

export function HomeApp() {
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
    cursor,
    setCursor,
  } = useAppState();
  const palette = useCommandPalette();
  const router = useRouter();

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <Sidebar
        items={items}
        filter={filter}
        currentPage="home"
        cursor={cursor}
        onSelectDay={(d) => {
          setCursor(d);
          router.push("/calendar");
        }}
        onFilter={setFilter}
        onAdd={() => setAddOpen(true)}
        onOpenPalette={() => palette.setOpen(true)}
      />

      <HomeDashboard
        items={visibleItems}
        selectedId={selectedId}
        onSelectItem={selectItem}
        onLog={logReplacement}
        onAdd={() => setAddOpen(true)}
        hasItems={visibleItems.length > 0}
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
