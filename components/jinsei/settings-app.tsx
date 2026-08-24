"use client";

import { useRouter } from "next/navigation";
import { useAppState } from "@/lib/app-state";
import { Sidebar } from "./sidebar";
import { DetailPanel } from "./detail-panel";
import { AddItemModal } from "./add-item-modal";
import { CommandPalette, useCommandPalette } from "./command-palette";

export function SettingsApp() {
  const {
    items,
    selectedItem,
    selectedId,
    setSelectedId,
    selectItem,
    filter,
    setFilter,
    addOpen,
    setAddOpen,
    logReplacement,
    addItem,
    cursor,
    setCursor,
  } = useAppState();
  const palette = useCommandPalette();
  const router = useRouter();

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <Sidebar
        items={items}
        filter={filter}
        currentPage="settings"
        cursor={cursor}
        onSelectDay={(d) => {
          setCursor(d);
          router.push("/calendar");
        }}
        onFilter={setFilter}
        onAdd={() => setAddOpen(true)}
        onOpenPalette={() => palette.setOpen(true)}
      />

      <main className="relative flex min-w-0 flex-1 flex-col overflow-auto bg-background">
        <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
          <h1 className="text-[18px] font-medium tracking-tight text-foreground">
            Settings
          </h1>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
          <p className="text-[13px] text-muted-foreground">
            More settings are coming soon.
          </p>
        </div>
      </main>

      {selectedItem && (
        <DetailPanel
          item={selectedItem}
          onClose={() => setSelectedId(null)}
          onLog={() => logReplacement(selectedItem.id)}
        />
      )}

      {addOpen && (
        <AddItemModal onClose={() => setAddOpen(false)} onSave={addItem} />
      )}

      <CommandPalette
        items={items}
        open={palette.open}
        onOpenChange={palette.setOpen}
        onSelectItem={selectItem}
        onAdd={() => setAddOpen(true)}
      />
    </div>
  );
}
