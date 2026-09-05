"use client";

import { useAppState } from "@/lib/app-state";
import { HomeDashboard } from "./home-dashboard";

export function HomeApp() {
  const { visibleItems, filter, selectedId, selectItem, setLogModalItemId, setAddOpen } =
    useAppState();

  return (
    <HomeDashboard
      items={visibleItems}
      selectedId={selectedId}
      onSelectItem={selectItem}
      onLog={setLogModalItemId}
      onAdd={() => setAddOpen(true)}
      hasItems={visibleItems.length > 0}
      filtered={Boolean(filter)}
    />
  );
}
