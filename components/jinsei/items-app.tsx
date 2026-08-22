"use client";

import { useItems } from "@/lib/use-items";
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
    setSelectedId,
    filter,
    setFilter,
    addOpen,
    setAddOpen,
    logReplacement,
    addItem,
  } = useItems();
  const palette = useCommandPalette();

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <Sidebar
        items={items}
        filter={filter}
        currentPage="items"
        onSelectItem={setSelectedId}
        onFilter={setFilter}
        onAdd={() => setAddOpen(true)}
        onOpenPalette={() => palette.setOpen(true)}
      />

      <ItemsView
        items={visibleItems}
        filter={filter}
        onSelectItem={setSelectedId}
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
        onSelectItem={setSelectedId}
        onAdd={() => setAddOpen(true)}
      />
    </div>
  );
}
