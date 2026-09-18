"use client";

import { useRouter } from "next/navigation";
import { useAppState } from "@/lib/app-state";
import { ItemsView } from "./items-view";

export function ItemsApp() {
  const { visibleItems, loading, filter, selectedId, selectItem, setAddOpen } = useAppState();
  const router = useRouter();

  return (
    <ItemsView
      items={visibleItems}
      loading={loading}
      filter={filter}
      selectedId={selectedId}
      onOpenItem={selectItem}
      onOpenItemFull={(id) => router.push(`/items/${id}`)}
      onAdd={() => setAddOpen(true)}
      hasItems={visibleItems.length > 0}
    />
  );
}
