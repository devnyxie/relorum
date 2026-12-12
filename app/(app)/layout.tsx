"use client";

import { useAppState } from "@/lib/app-state";
import type { AuthUser } from "@/lib/auth-api";
import { useSidebarPreference } from "@/lib/app-sidebar";
import { cn } from "@/lib/utils";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppOverlays } from "@/components/app/app-overlays";
import { AppProviders, RequireAuth } from "@/components/app/app-providers";
import { CommandPalette } from "@/components/app/command-palette";
import { NavFrameProvider, useNavFrame } from "@/components/app/nav/nav-frame";

// A new account goes through setup before it sees the app.
function setupRedirect(user: AuthUser): string | null {
  return user.setup_completed_at ? null : "/setup";
}

// Renders the navigation/overlays/CommandPalette once, shared by every page
// under this route group, so they stay mounted across client-side
// navigation instead of remounting (and replaying entrance animations) on
// every route change.
function AppShell({ children }: { children: React.ReactNode }) {
  const { items, openItem, setAddOpen, palette } = useAppState();
  const frame = useNavFrame();
  const { direction, Before, After } = frame;
  const [sidebarOpen, setSidebarOpen] = useSidebarPreference();

  // The page holds the same position in the tree under every navigation
  // layout, so crossing the phone breakpoint or switching layouts never
  // remounts it.
  return (
    <SidebarProvider
      open={sidebarOpen}
      onOpenChange={setSidebarOpen}
      data-vaul-drawer-wrapper
      className={cn(
        "h-dvh min-h-0 overflow-hidden bg-background text-foreground",
        direction === "row" ? "flex-row" : "flex-col",
      )}
    >
      <NavFrameProvider value={frame}>
        {Before ? <Before /> : null}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>

        {After ? <After /> : null}

        <AppOverlays />

        <CommandPalette
          items={items}
          open={palette.open}
          onOpenChange={palette.setOpen}
          onSelectItem={openItem}
          onAdd={() => setAddOpen(true)}
        />
      </NavFrameProvider>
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
