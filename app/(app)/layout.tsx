"use client";

import { usePathname, useRouter } from "next/navigation";
import { useAppState } from "@/lib/app-state";
import { Sidebar, type Page } from "@/components/jinsei/sidebar";
import { DetailPanel } from "@/components/jinsei/detail-panel";
import { AddItemModal } from "@/components/jinsei/add-item-modal";
import { CommandPalette } from "@/components/jinsei/command-palette";

function pageForPathname(pathname: string): Page {
  if (pathname.startsWith("/items")) return "items";
  if (pathname.startsWith("/calendar")) return "calendar";
  if (pathname.startsWith("/settings")) return "settings";
  return "home";
}

// Renders Sidebar/DetailPanel/AddItemModal/CommandPalette once, shared by
// every page under this route group, so they stay mounted across
// client-side navigation instead of remounting (and replaying entrance
// animations) on every route change - see the plan doc for why this
// couldn't be fixed by patching DetailPanel alone.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const {
    items,
    selectedItem,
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
    setSelectedDay,
    palette,
  } = useAppState();
  const pathname = usePathname();
  const router = useRouter();
  const currentPage = pageForPathname(pathname);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <Sidebar
        items={items}
        filter={filter}
        currentPage={currentPage}
        cursor={cursor}
        onSelectDay={(d) => {
          setCursor(d);
          setSelectedDay(d);
          if (currentPage !== "calendar") router.push("/calendar");
        }}
        onFilter={setFilter}
        onAdd={() => setAddOpen(true)}
        onOpenPalette={() => palette.setOpen(true)}
      />

      {children}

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
