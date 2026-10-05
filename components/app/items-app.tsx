"use client";

import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { ItemsView } from "./items-view";

export function ItemsApp() {
  const { items, visibleItems, loading, loadFailed, reloadItems, filter, setFilter, selectedId, openItem, setAddOpen } = useAppState();
  const { user } = useAuth();

  return (
    <ItemsView
      items={visibleItems}
      allItems={items}
      loading={loading}
      loadFailed={loadFailed}
      onRetry={reloadItems}
      filter={filter}
      onFilter={setFilter}
      currency={user?.currency}
      selectedId={selectedId}
      onOpenItem={openItem}
      onAdd={() => setAddOpen(true)}
      hasItems={items.length > 0}
    />
  );
}
