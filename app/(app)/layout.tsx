"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AppStateProvider, useAppState } from "@/lib/app-state";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { Sidebar, type Page } from "@/components/app/sidebar";
import { DetailPanel } from "@/components/app/detail-panel";
import { AddItemModal } from "@/components/app/add-item-modal";
import { LogEventModal } from "@/components/app/log-event-modal";
import { CommandPalette } from "@/components/app/command-palette";
import { DotMatrixLoader } from "@/components/ui/dot-matrix-loader";

function pageForPathname(pathname: string): Page {
  if (pathname.startsWith("/calendar")) return "calendar";
  if (pathname.startsWith("/expenses")) return "expenses";
  if (pathname.startsWith("/settings")) return "settings";
  if (pathname.startsWith("/items")) return "items";
  // "/" is Home; "/overview" redirects there.
  return "home";
}

// A full item detail page already shows everything the mini panel does
// (and more) - showing the panel on top of it for the same item would be
// redundant. Navigating back to /items reopens the panel naturally since
// selectedId isn't touched by this route change.
function isItemDetailPathname(pathname: string): boolean {
  return /^\/items\/[^/]+$/.test(pathname);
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
    presetSeries,
    closeAddItem,
    logModalItemId,
    setLogModalItemId,
    logReplacement,
    addItem,
    trackSeries,
    trackBinding,
    linkSeries,
    linkBinding,
    unlinkSeries,
    unbind,
    extendInterval,
    addStock,
    cursor,
    setCursor,
    palette,
  } = useAppState();
  const pathname = usePathname();
  const router = useRouter();
  const currentPage = pageForPathname(pathname);
  const isItemDetailRoute = isItemDetailPathname(pathname);
  const activeItem = isItemDetailRoute
    ? items.find((i) => i.id === pathname.slice("/items/".length)) ?? null
    : null;

  // middleware.ts already redirects signed-out visitors to /marketing based
  // on cookie *presence* (cheap, no DB round-trip at the edge) - this is
  // the authoritative follow-up check, catching a cookie that's present
  // but whose session has expired or been revoked server-side. Sent to
  // /marketing rather than /signin to match that same default.
  const { user, loading: authLoading } = useAuth();
  useEffect(() => {
    if (!authLoading && !user) router.replace("/marketing");
  }, [authLoading, user, router]);

  // Covers the initial session check, not just the redirect that follows
  // it - without this the shell (sidebar, empty main area) flashed for a
  // beat before either the real content or the redirect kicked in.
  if (authLoading) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-background text-muted-foreground">
        <DotMatrixLoader size={32} />
      </div>
    );
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <Sidebar
        items={items}
        filter={filter}
        currentPage={currentPage}
        activeItem={activeItem}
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

      {/* Settings has no item concept - hide the panel there without
          touching selectedId, so it's exactly as the user left it on
          returning to a page where items live. Also hidden on an item's own
          full detail page - see isItemDetailPathname above. */}
      {selectedItem && currentPage !== "settings" && !isItemDetailRoute && (
        <DetailPanel
          item={selectedItem}
          onClose={() => setSelectedId(null)}
          onLog={() => setLogModalItemId(selectedItem.id)}
          onLinkSeries={(seriesId) => linkSeries(selectedItem.id, seriesId)}
          onLinkBinding={(binding) => linkBinding(selectedItem.id, binding)}
          onUnlinkSeries={() => unlinkSeries(selectedItem.id)}
          onUnbind={() => unbind(selectedItem.id)}
          onExtend={() => extendInterval(selectedItem.id)}
          onAddStock={(quantity, price) => addStock(selectedItem.id, quantity, price)}
          onOpenFull={() => router.push(`/items/${selectedItem.id}`)}
        />
      )}

      <AddItemModal
        open={addOpen}
        onClose={closeAddItem}
        onSave={addItem}
        onTrack={trackSeries}
        onTrackBinding={trackBinding}
        initialSeries={presetSeries}
      />

      {logModalItemId && (() => {
        const logItem = items.find((i) => i.id === logModalItemId);
        if (!logItem) return null;
        return (
          <LogEventModal
            item={logItem}
            onClose={() => setLogModalItemId(null)}
            onSave={(occurredAt) => {
              logReplacement(logModalItemId, occurredAt);
              setLogModalItemId(null);
            }}
          />
        );
      })()}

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
