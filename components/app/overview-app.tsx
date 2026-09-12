"use client";

import { useAppState } from "@/lib/app-state";
import { OverviewView } from "./overview-view";

export function OverviewApp() {
  const { visibleItems, loading, filter, selectedId, selectItem, setLogModalItemId, setAddOpen } =
    useAppState();

  return (
    <OverviewView
      items={visibleItems}
      loading={loading}
      filter={filter}
      selectedId={selectedId}
      onSelectItem={selectItem}
      onLog={setLogModalItemId}
      onAdd={() => setAddOpen(true)}
      hasItems={visibleItems.length > 0}
    />
  );
}
