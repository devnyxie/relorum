"use client";

import { useAppState } from "@/lib/app-state";
import { HomeView } from "./home-view";

export function HomeApp() {
  const { visibleItems, loading, selectedId, selectItem, setLogModalItemId } = useAppState();

  return (
    <HomeView
      items={visibleItems}
      loading={loading}
      selectedId={selectedId}
      onSelectItem={selectItem}
      onLog={setLogModalItemId}
    />
  );
}
