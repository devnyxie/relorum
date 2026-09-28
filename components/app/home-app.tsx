"use client";

import { useAppState } from "@/lib/app-state";
import { HomeView } from "./home-view";

export function HomeApp() {
  const { visibleItems, loading, selectedId, goals, openAddGoal, openGoalDetail } = useAppState();

  return (
    <HomeView
      items={visibleItems}
      loading={loading}
      selectedId={selectedId}
      goals={goals}
      onNewGoal={openAddGoal}
      onOpenGoal={openGoalDetail}
    />
  );
}
