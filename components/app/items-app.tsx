"use client";

import { useRouter } from "next/navigation";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { ItemsView } from "./items-view";

export function ItemsApp() {
  const { items, visibleItems, loading, filter, setFilter, selectedId, setAddOpen } = useAppState();
  const { user } = useAuth();
  const router = useRouter();

  return (
    <ItemsView
      items={visibleItems}
      allItems={items}
      loading={loading}
      filter={filter}
      onFilter={setFilter}
      currency={user?.currency}
      selectedId={selectedId}
      onOpenItem={(id) => router.push(`/items/${id}`)}
      onAdd={() => setAddOpen(true)}
      hasItems={visibleItems.length > 0}
    />
  );
}
