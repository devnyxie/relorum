"use client";

import { useAppState } from "@/lib/app-state";
import { HomeView } from "./home-view";

export function HomeApp() {
  const { visibleItems, loading, selectedId } = useAppState();

  return (
    <HomeView
      items={visibleItems}
      loading={loading}
      selectedId={selectedId}
    />
  );
}
