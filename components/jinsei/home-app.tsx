"use client";

import { useAppState } from "@/lib/app-state";
import { HomeDashboard } from "./home-dashboard";

export function HomeApp() {
  const { visibleItems, selectedId, selectItem, logReplacement, setAddOpen } = useAppState();

  return (
    <HomeDashboard
      items={visibleItems}
      selectedId={selectedId}
      onSelectItem={selectItem}
      onLog={logReplacement}
      onAdd={() => setAddOpen(true)}
      hasItems={visibleItems.length > 0}
    />
  );
}
