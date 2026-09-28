"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AppStateProvider, useAppState } from "@/lib/app-state";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { cn } from "@/lib/utils";
import { Sidebar, type Page } from "@/components/app/sidebar";
import { BottomTabBar } from "@/components/app/bottom-tab-bar";
import { AddItemModal } from "@/components/app/add-item-modal";
import { GoalFormModal } from "@/components/app/goal-form-modal";
import { GoalDetailSheet } from "@/components/app/goal-detail-sheet";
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

// Renders Sidebar/AddItemModal/CommandPalette once, shared by every page
// under this route group, so they stay mounted across client-side
// navigation instead of remounting (and replaying entrance animations) on
// every route change. `modal` is the @modal parallel-route slot - it
// renders the item detail sheet (see app/(app)/@modal/(.)items/[id]) on
// top of whatever `children` is currently showing; the item's own
// selection state (selectedItem) is derived from the URL in
// lib/use-items.ts, not owned here.
function AppShell({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  const {
    items,
    selectedItem,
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
    cursor,
    setCursor,
    palette,
    goals,
    addGoalOpen,
    viewingGoalId,
    closeGoalForm,
    createGoal,
    updateGoal,
    setGoalSchedule,
    removeGoalSchedule,
    closeGoalDetail,
    contributeGoal,
    adjustGoalProgress,
    completeGoal,
    reopenGoal,
    deleteGoal,
  } = useAppState();
  const pathname = usePathname();
  const router = useRouter();
  const currentPage = pageForPathname(pathname);
  const isDesktop = useIsDesktop();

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

  // isDesktop is null for one tick until the media query resolves - default
  // to the desktop row layout meanwhile rather than a blank shell, since
  // most sessions load on desktop width anyway.
  const nav = isDesktop === false ? (
    <BottomTabBar currentPage={currentPage} />
  ) : (
    <Sidebar
      items={items}
      currentPage={currentPage}
      activeItem={selectedItem}
      cursor={cursor}
      onSelectDay={(d) => {
        setCursor(d);
        if (currentPage !== "calendar") router.push("/calendar");
      }}
      onAdd={() => setAddOpen(true)}
      onOpenPalette={() => palette.setOpen(true)}
    />
  );

  return (
    <div
      data-vaul-drawer-wrapper
      className={cn(
        "flex h-dvh w-full overflow-hidden bg-background text-foreground",
        isDesktop === false ? "flex-col" : "flex-row",
      )}
    >
      {isDesktop !== false && nav}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
      {modal}

      {isDesktop === false && nav}

      <AddItemModal
        open={addOpen}
        onClose={closeAddItem}
        onSave={addItem}
        onTrack={trackSeries}
        onTrackBinding={trackBinding}
        initialSeries={presetSeries}
      />

      <GoalFormModal
        open={addGoalOpen}
        onClose={closeGoalForm}
        onCreate={createGoal}
        onSetSchedule={setGoalSchedule}
      />

      {viewingGoalId && (() => {
        const viewedGoal = goals.find((g) => g.id === viewingGoalId);
        if (!viewedGoal) return null;
        return (
          <GoalDetailSheet
            goal={viewedGoal}
            currency={user?.currency || "USD"}
            onClose={closeGoalDetail}
            onDeposit={contributeGoal}
            onAdjustProgress={adjustGoalProgress}
            onUpdate={updateGoal}
            onSetSchedule={setGoalSchedule}
            onRemoveSchedule={removeGoalSchedule}
            onComplete={completeGoal}
            onReopen={reopenGoal}
            onDelete={deleteGoal}
          />
        );
      })()}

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
        onSelectItem={(id) => router.push(`/items/${id}`)}
        onAdd={() => setAddOpen(true)}
      />
    </div>
  );
}

export default function AppLayout({
  children,
  modal,
}: {
  children: React.ReactNode;
  modal: React.ReactNode;
}) {
  return (
    <AuthProvider>
      <AppStateProvider>
        <AppShell modal={modal}>{children}</AppShell>
      </AppStateProvider>
    </AuthProvider>
  );
}
