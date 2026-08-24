"use client";

import { useRouter } from "next/navigation";
import { useAppState } from "@/lib/app-state";
import { Sidebar } from "./sidebar";
import { ItemsView } from "./items-view";
import { DetailPanel } from "./detail-panel";
import { AddItemModal } from "./add-item-modal";
import { CommandPalette, useCommandPalette } from "./command-palette";

export function ItemsApp() {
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
        currentPage="items"
        cursor={cursor}
        onSelectDay={(d) => {
          setCursor(d);
          router.push("/calendar");
        }}
        onFilter={setFilter}
        onAdd={() => setAddOpen(true)}
        onOpenPalette={() => palette.setOpen(true)}
      />

      <ItemsView
        items={visibleItems}
        filter={filter}
        selectedId={selectedId}
        onSelectItem={selectItem}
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
