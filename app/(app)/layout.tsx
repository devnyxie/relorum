"use client";

import { usePathname } from "next/navigation";
import { useAppState } from "@/lib/app-state";
import type { AuthUser } from "@/lib/auth-api";
import { useHasSidebar, useSidebarPreference } from "@/lib/app-sidebar";
import { cn } from "@/lib/utils";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppOverlays } from "@/components/app/app-overlays";
import { AppProviders, RequireAuth } from "@/components/app/app-providers";
import { AppSidebar, type Page } from "@/components/app/sidebar";
import { BottomTabBar } from "@/components/app/bottom-tab-bar";
import { CommandPalette } from "@/components/app/command-palette";

function pageForPathname(pathname: string): Page {
  if (pathname.startsWith("/calendar")) return "calendar";
  if (pathname.startsWith("/expenses")) return "expenses";
  if (pathname.startsWith("/settings")) return "settings";
  if (pathname.startsWith("/tracked")) return "tracked";
  // "/" is Home; "/overview" redirects there.
  return "home";
}

// A new account goes through setup before it sees the app.
function setupRedirect(user: AuthUser): string | null {
  return user.setup_completed_at ? null : "/setup";
}

// Renders the sidebar/overlays/CommandPalette once, shared by every page under
// this route group, so they stay mounted across client-side navigation
// instead of remounting (and replaying entrance animations) on every route
// change.
function AppShell({ children }: { children: React.ReactNode }) {
  const { items, routeItem, openItem, setPinned, setAddOpen, palette } = useAppState();
  const pathname = usePathname();
  const currentPage = pageForPathname(pathname);
  const hasSidebar = useHasSidebar();
  const [sidebarOpen, setSidebarOpen] = useSidebarPreference();

  // The provider wraps both layouts so crossing the breakpoint doesn't
  // remount the page.
  return (
    <SidebarProvider
      open={sidebarOpen}
      onOpenChange={setSidebarOpen}
      data-vaul-drawer-wrapper
      className={cn(
        "h-dvh min-h-0 overflow-hidden bg-background text-foreground",
        hasSidebar ? "flex-row" : "flex-col",
      )}
    >
      {hasSidebar && (
        <AppSidebar
          items={items}
          currentPage={currentPage}
          activeItem={routeItem}
          onAdd={() => setAddOpen(true)}
          onOpenPalette={() => palette.setOpen(true)}
          onUnpin={(id) => setPinned(id, false)}
        />
      )}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>

      {!hasSidebar && <BottomTabBar currentPage={currentPage} />}

      <AppOverlays />

      <CommandPalette
        items={items}
        open={palette.open}
        onOpenChange={palette.setOpen}
        onSelectItem={openItem}
        onAdd={() => setAddOpen(true)}
      />
    </SidebarProvider>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppProviders>
      <RequireAuth redirectFor={setupRedirect}>
        <AppShell>{children}</AppShell>
      </RequireAuth>
    </AppProviders>
  );
}
