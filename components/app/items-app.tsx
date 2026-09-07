"use client";

import { useAppState } from "@/lib/app-state";
import { ItemsView } from "./items-view";

export function ItemsApp() {
  const { visibleItems, filter, selectedId, selectItem, setAddOpen } = useAppState();

  return (
    <ItemsView
      items={visibleItems}
      filter={filter}
      selectedId={selectedId}
      onSelectItem={selectItem}
      onAdd={() => setAddOpen(true)}
      hasItems={visibleItems.length > 0}
    />
  );
}
