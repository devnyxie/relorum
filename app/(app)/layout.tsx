"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AppStateProvider, useAppState } from "@/lib/app-state";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { Sidebar, type Page } from "@/components/jinsei/sidebar";
import { DetailPanel } from "@/components/jinsei/detail-panel";
import { AddItemModal } from "@/components/jinsei/add-item-modal";
import { CommandPalette } from "@/components/jinsei/command-palette";

function pageForPathname(pathname: string): Page {
  if (pathname.startsWith("/items")) return "items";
  if (pathname.startsWith("/calendar")) return "calendar";
  if (pathname.startsWith("/expenses")) return "expenses";
  if (pathname.startsWith("/settings")) return "settings";
  return "home";
}

// Renders Sidebar/DetailPanel/AddItemModal/CommandPalette once, shared by
// every page under this route group, so they stay mounted across
// client-side navigation instead of remounting (and replaying entrance
// animations) on every route change - see the plan doc for why this
// couldn't be fixed by patching DetailPanel alone.
function AppShell({ children }: { children: React.ReactNode }) {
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
    editItem,
    editHistoryEvent,
    removeHistoryEvent,
    removeHistoryEvents,
    removeItem,
    addBankLink,
    removeBankLink,
    extendInterval,
    addBackup,
    setBackupCount,
    cursor,
    setCursor,
    palette,
  } = useAppState();
  const pathname = usePathname();
  const router = useRouter();
  const currentPage = pageForPathname(pathname);

  // middleware.ts already redirects signed-out visitors to /marketing based
  // on cookie *presence* (cheap, no DB round-trip at the edge) - this is
  // the authoritative follow-up check, catching a cookie that's present
  // but whose session has expired or been revoked server-side. Sent to
  // /marketing rather than /signin to match that same default.
  const { user, loading } = useAuth();
  useEffect(() => {
    if (!loading && !user) router.replace("/marketing");
  }, [loading, user, router]);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <Sidebar
        items={items}
        filter={filter}
        currentPage={currentPage}
        cursor={cursor}
        onSelectDay={(d) => {
          setCursor(d);
          if (currentPage !== "calendar") router.push("/calendar");
        }}
        onFilter={setFilter}
        onAdd={() => setAddOpen(true)}
        onOpenPalette={() => palette.setOpen(true)}
      />

      {children}

      {selectedItem && (
        <DetailPanel
          key={selectedItem.id}
          item={selectedItem}
          onClose={() => setSelectedId(null)}
          onLog={() => logReplacement(selectedItem.id)}
          onEdit={(input) => editItem(selectedItem.id, input)}
          onEditHistoryEvent={(eventId, input) => editHistoryEvent(selectedItem.id, eventId, input)}
          onRemoveHistoryEvent={(eventId) => removeHistoryEvent(selectedItem.id, eventId)}
          onRemoveHistoryEvents={(eventIds) => removeHistoryEvents(selectedItem.id, eventIds)}
          onDelete={() => removeItem(selectedItem.id)}
          onAddBankLink={(input) => addBankLink(selectedItem.id, input)}
          onRemoveBankLink={(linkId) => removeBankLink(selectedItem.id, linkId)}
          onExtend={() => extendInterval(selectedItem.id)}
          onAddBackup={(quantity, price) => addBackup(selectedItem.id, quantity, price)}
          onSetBackupCount={(count) => setBackupCount(selectedItem.id, count)}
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

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <AppStateProvider>
        <AppShell>{children}</AppShell>
      </AppStateProvider>
    </AuthProvider>
  );
}
