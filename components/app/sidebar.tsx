"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus, Command, PanelLeftClose, PanelLeftOpen, PinOff } from "lucide-react";
import { type Item } from "@/lib/domain";
import { useTrackedGroup } from "@/lib/tracked-sidebar";
import { NAV, SETTINGS_LINK, settingsHref, settingsSectionsFor, type Page } from "@/lib/nav-items";
import { useAuth } from "@/lib/auth-context";
import { useNavGroupOpen } from "@/lib/use-nav-group-open";
import { useWhatsNew } from "@/lib/use-whats-new";
import { cn } from "@/lib/utils";
import { MiniCalendar } from "./mini-calendar";
import { IconTooltip } from "@/components/ui/tooltip";
import { SidebarBrand } from "./sidebar-brand";
import { SidebarNavLink } from "./sidebar-nav-link";
import { SidebarFooter, SidebarRailFooter } from "./sidebar-footer";
import { SidebarNavGroup, SidebarTreeDivider, SidebarTreeItem } from "./sidebar-nav-group";
import { ItemIcon } from "./item-icon";

export type { Page };

const COLLAPSED_KEY = "app:sidebar-collapsed";

// Without a saved choice the sidebar collapses to its rail below this width:
// expanded it takes 256px, which leaves a tablet's content only ~512px.
const AUTO_COLLAPSE_BELOW = 1024;

function initialCollapsed(): boolean {
  try {
    const saved = localStorage.getItem(COLLAPSED_KEY);
    if (saved !== null) return saved === "1";
  } catch {
    // Private browsing / storage disabled - fall through to the width rule.
  }
  return window.innerWidth < AUTO_COLLAPSE_BELOW;
}

export function Sidebar({
  items,
  cursor,
  currentPage,
  activeItem,
  onSelectDay,
  onAdd,
  onOpenPalette,
  onUnpin,
}: {
  items: Item[];
  cursor: Date;
  currentPage: Page;
  activeItem: Item | null;
  onSelectDay: (d: Date) => void;
  onAdd: () => void;
  onOpenPalette: () => void;
  onUnpin: (id: string) => void;
}) {
  // const showMiniCalendar = currentPage !== "settings" && currentPage !== "expenses";
  const showMiniCalendar = false;

  // Remembered across reloads (not just client-side nav, which already
  // keeps this component mounted) - a collapse preference that resets on
  // every visit would defeat the point of it. Read during the first render:
  // the shell only mounts after auth resolves on the client, so there is no
  // server markup to mismatch, and reading in an effect would flash the
  // expanded sidebar before collapsing it on every reload.
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  // Here, not in each footer, so a dismissal survives collapsing the sidebar.
  const whatsNew = useWhatsNew();

  const tracked = useTrackedGroup(items, currentPage);
  const [settingsOpen, setSettingsOpen] = useNavGroupOpen(currentPage, "settings");
  const { user } = useAuth();
  const pathname = usePathname();
  function toggleCollapsed() {
    setCollapsed((v) => {
      const next = !v;
      try {
        localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // Nothing to persist to - the in-memory toggle still works for
        // this session.
      }
      return next;
    });
  }

  if (collapsed) {
    return (
      <aside className="flex h-full w-14 shrink-0 flex-col items-center border-r border-border bg-surface py-4">
        <IconTooltip
          label="Expand sidebar"
          onClick={toggleCollapsed}
          className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-raised hover:text-foreground"
        >
          <PanelLeftOpen className="h-3.5 w-3.5" />
        </IconTooltip>

        <IconTooltip
          label="Search (⌘K)"
          onClick={onOpenPalette}
          className="mt-1 flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-raised hover:text-foreground"
        >
          <Command className="h-4 w-4" />
        </IconTooltip>

        <nav className="mt-4 flex flex-col gap-1">
          {[...NAV, SETTINGS_LINK].map(({ key, label, icon: Icon, href }) => {
            const active = currentPage === key;
            return (
              <IconTooltip
                key={key}
                label={label}
                render={
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex size-9 items-center justify-center rounded-md transition-colors",
                      active
                        ? "bg-raised text-foreground"
                        : "text-muted-foreground hover:bg-raised/60 hover:text-foreground",
                    )}
                  />
                }
              >
                <Icon className="h-4 w-4" />
              </IconTooltip>
            );
          })}
        </nav>

        <div className="flex-1" />

        <SidebarRailFooter whatsNew={whatsNew}>
          <IconTooltip
            label="Add item"
            onClick={onAdd}
            className="flex size-9 items-center justify-center rounded-md bg-accent text-accent-foreground transition-opacity hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
          </IconTooltip>
        </SidebarRailFooter>
      </aside>
    );
  }

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-border bg-surface">
      <SidebarBrand
        label="Relorum"
        collapseAction={
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Collapse sidebar"
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-raised hover:text-foreground"
          >
            <PanelLeftClose className="h-3.5 w-3.5" />
          </button>
        }
      />

      {/* Search + add - right below the brand row, so both are reachable
          without scrolling past the nav first. */}
      <div className="flex items-center gap-2 px-3 pb-4">
        <button
          type="button"
          onClick={onOpenPalette}
          className="flex flex-1 items-center justify-between rounded-md border border-border px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-raised hover:text-foreground"
        >
          <span className="flex items-center gap-1.5">
            <Command className="h-3.5 w-3.5" />
            Search
          </span>
          <span className="rounded border border-border px-1 text-caption2 text-faint">⌘K</span>
        </button>
        <button
          type="button"
          onClick={onAdd}
          aria-label="Add item"
          className="flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground transition-opacity hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      {/* Primary nav */}
      <nav className="flex min-h-0 flex-col gap-0.5 overflow-y-auto px-3 pb-4">
        {NAV.map(({ key, label, icon, href }) =>
          key === "tracked" ? (
            <SidebarNavGroup
              key={key}
              href={href}
              label={label}
              icon={icon}
              // An open item is the true current page - Tracked itself reads
              // as active only down to that drill-in, never alongside it.
              active={currentPage === "tracked" && !activeItem}
              open={tracked.open}
              onOpenChange={tracked.setOpen}
            >
              {tracked.pinned.map((item) => (
                <ItemTreeRow
                  key={item.id}
                  item={item}
                  active={activeItem?.id === item.id}
                  action={
                    <IconTooltip
                      label="Unpin"
                      onClick={() => onUnpin(item.id)}
                      className="flex size-6 items-center justify-center rounded text-faint transition-colors hover:bg-raised hover:text-foreground"
                    >
                      <PinOff className="h-3.5 w-3.5" />
                    </IconTooltip>
                  }
                />
              ))}
              {tracked.pinned.length > 0 && tracked.recent.length > 0 && <SidebarTreeDivider />}
              {tracked.recent.map((item) => (
                <ItemTreeRow key={item.id} item={item} active={activeItem?.id === item.id} />
              ))}
              <SidebarTreeItem href={href} active={false} last>
                <span className="pl-0.5 text-xs text-faint">Show all</span>
              </SidebarTreeItem>
            </SidebarNavGroup>
          ) : (
            <SidebarNavLink
              key={key}
              href={href}
              label={label}
              icon={icon}
              active={currentPage === key}
            />
          ),
        )}
        <SidebarNavGroup
          href={SETTINGS_LINK.href}
          label={SETTINGS_LINK.label}
          icon={SETTINGS_LINK.icon}
          active={false}
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
        >
          {settingsSectionsFor(!!user?.is_admin).map(({ slug, label, icon: Icon }, i, all) => (
            <SidebarTreeItem
              key={slug}
              href={settingsHref(slug)}
              active={pathname.startsWith(settingsHref(slug))}
              last={i === all.length - 1}
            >
              <Icon className="size-4 shrink-0" />
              <span className="truncate">{label}</span>
            </SidebarTreeItem>
          ))}
        </SidebarNavGroup>
      </nav>

      <div className="flex-1 overflow-y-auto">
        <div className="px-4">
          {showMiniCalendar && (
            <MiniCalendar
              items={items}
              selectedDay={cursor}
              onSelectDay={onSelectDay}
            />
          )}
        </div>
      </div>

      {/* Pinned to the bottom so the app's version reads as app-level, not
          another destination in the nav. */}
      <SidebarFooter whatsNew={whatsNew} />
    </aside>
  );
}

function ItemTreeRow({ item, active, action }: { item: Item; active: boolean; action?: React.ReactNode }) {
  return (
    <SidebarTreeItem href={`/tracked/${item.id}`} active={active} last={false} action={action}>
      <ItemIcon item={item} size="sm" />
      <span className="truncate">{item.name}</span>
    </SidebarTreeItem>
  );
}
