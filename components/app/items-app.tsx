"use client";

import { useAppState } from "@/lib/app-state";
import { usePrimaryCurrency } from "@/lib/auth-context";
import { ItemsView } from "./items-view";

export function ItemsApp() {
  const { items, tags, createTag, visibleItems, loading, loadFailed, reloadItems, filter, setFilter, selectedId, openItem, setAddOpen, removeItems } = useAppState();
  const currency = usePrimaryCurrency();

  return (
    <ItemsView
      items={visibleItems}
      allItems={items}
      tags={tags}
      loading={loading}
      loadFailed={loadFailed}
      onRetry={reloadItems}
      filter={filter}
      onFilter={setFilter}
      currency={currency}
      selectedId={selectedId}
      onOpenItem={openItem}
      onAdd={() => setAddOpen(true)}
      onDeleteItems={removeItems}
      onCreateTag={async (name, color) => (await createTag(name, color)) !== null}
      hasItems={items.length > 0}
    />
  );
}
