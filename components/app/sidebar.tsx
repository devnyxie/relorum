"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus,
  LayoutGrid,
  LayoutDashboard,
  Home,
  Boxes,
  CalendarDays,
  Receipt,
  Settings,
  Command,
  ShoppingBasket,
  HeartPulse,
  Smartphone,
  Wrench,
  Landmark,
  Car,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { type Item, CATEGORIES, categoryCounts } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { MiniCalendar } from "./mini-calendar";
import { IconTooltip } from "@/components/ui/tooltip";
import { SidebarBrand } from "./sidebar-brand";
import { SidebarNavLink } from "./sidebar-nav-link";
import { SidebarActiveItem } from "./sidebar-active-item";

export type Page = "home" | "items" | "calendar" | "expenses" | "settings";

const NAV: { key: Page; label: string; icon: typeof LayoutDashboard; href: string }[] = [
  { key: "home", label: "Home", icon: Home, href: "/" },
  { key: "items", label: "Items", icon: Boxes, href: "/items" },
  { key: "calendar", label: "Calendar", icon: CalendarDays, href: "/calendar" },
  { key: "expenses", label: "Expenses", icon: Receipt, href: "/expenses" },
];

const SETTINGS_LINK = { key: "settings" as const, label: "Settings", icon: Settings, href: "/settings" };

// One icon per category id - purely visual, gives the category list the
// same icon+label treatment the primary nav already has instead of leaving
// it as plain text rows.
const CATEGORY_ICONS: Record<string, typeof LayoutDashboard> = {
  household: ShoppingBasket,
  health: HeartPulse,
  digital: Smartphone,
  home: Wrench,
  finance: Landmark,
  transport: Car,
};

const COLLAPSED_KEY = "app:sidebar-collapsed";

export function Sidebar({
  items,
  cursor,
  filter,
  currentPage,
  activeItem,
  onSelectDay,
  onFilter,
  onAdd,
  onOpenPalette,
}: {
  items: Item[];
  cursor: Date;
  filter: string | null;
  currentPage: Page;
  activeItem: Item | null;
  onSelectDay: (d: Date) => void;
  onFilter: (c: string | null) => void;
  onAdd: () => void;
  onOpenPalette: () => void;
}) {
  const counts = categoryCounts(items);
  const showCategories =
    currentPage !== "settings" && currentPage !== "expenses";
  // const showMiniCalendar = currentPage !== "settings" && currentPage !== "expenses";
  const showMiniCalendar = false;

  // Remembered across reloads (not just client-side nav, which already
  // keeps this component mounted) - a collapse preference that resets on
  // every visit would defeat the point of it.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSED_KEY) === "1");
    } catch {
      // Private browsing / storage disabled - just stay expanded.
    }
  }, []);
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
          className="flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </IconTooltip>

        <IconTooltip
          label="Search (⌘K)"
          onClick={onOpenPalette}
          className="mt-1 flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
        >
          <Command className="h-4 w-4" />
        </IconTooltip>

        <nav className="mt-4 flex flex-col gap-1">
          {NAV.map(({ key, label, icon: Icon, href }) => {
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
                        ? "bg-card text-foreground"
                        : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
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

        <div className="flex flex-col gap-1.5 border-t border-border pt-3">
          <IconTooltip
            label={SETTINGS_LINK.label}
            render={
              <Link
                href={SETTINGS_LINK.href}
                aria-current={currentPage === "settings" ? "page" : undefined}
                className={cn(
                  "flex size-9 items-center justify-center rounded-md transition-colors",
                  currentPage === "settings"
                    ? "bg-card text-foreground"
                    : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
                )}
              />
            }
          >
            <Settings className="h-4 w-4" />
          </IconTooltip>
          <IconTooltip
            label="Add item"
            onClick={onAdd}
            className="flex size-9 items-center justify-center rounded-md bg-accent text-accent-foreground transition-opacity hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
          </IconTooltip>
        </div>
      </aside>
    );
  }

  return (
    <aside className="flex h-full w-56 shrink-0 flex-col border-r border-border bg-surface">
      <SidebarBrand
        label="Relorum"
        collapseAction={
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Collapse sidebar"
            className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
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
          className="flex flex-1 items-center justify-between rounded-md border border-border px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
        >
          <span className="flex items-center gap-1.5">
            <Command className="h-3.5 w-3.5" />
            Search
          </span>
          <span className="rounded border border-border px-1 text-2xs text-faint">⌘K</span>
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
      <nav className="flex flex-col gap-0.5 px-3 pb-4">
        {NAV.map(({ key, label, icon, href }) => {
          // An open item is the true current page - Items itself reads as
          // active only down to that drill-in, never alongside it.
          const isDrilledInto = key === "items" && activeItem;
          return (
            <Fragment key={key}>
              <SidebarNavLink
                href={href}
                label={label}
                icon={icon}
                active={currentPage === key && !isDrilledInto}
              />
              {isDrilledInto && <SidebarActiveItem item={activeItem} />}
            </Fragment>
          );
        })}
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

          {showCategories && (
            <div className="mt-6">
              <h2 className="px-1 text-2xs font-medium uppercase tracking-widest text-faint">
                Categories
              </h2>
              <ul className="mt-2 flex flex-col gap-0.5">
                {CATEGORIES.map((cat) => {
                  const active = filter === cat.name;
                  const count = counts[cat.name] ?? 0;
                  const CatIcon = CATEGORY_ICONS[cat.id] ?? LayoutGrid;
                  return (
                    <li key={cat.id}>
                      <button
                        type="button"
                        onClick={() => onFilter(active ? null : cat.name)}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-r-md border-l-2 py-1.5 pl-2 pr-2 text-left transition-colors hover:bg-card",
                          active ? "border-accent bg-card" : "border-transparent",
                        )}
                      >
                        <CatIcon
                          className={cn(
                            "h-3.5 w-3.5 shrink-0",
                            active ? "text-foreground" : "text-muted-foreground",
                          )}
                        />
                        <span
                          className={cn(
                            "flex-1 truncate text-sm",
                            active ? "text-foreground" : "text-muted-foreground",
                          )}
                        >
                          {cat.name}
                        </span>
                        <span className="shrink-0 text-2xs tabular-nums text-faint">
                          {count}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {filter && (
                <button
                  type="button"
                  onClick={() => onFilter(null)}
                  className="mt-1.5 px-2 text-2xs text-accent/80 transition-colors hover:text-accent"
                >
                  Clear filter
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Settings - separated from the primary nav above, pinned to the
          bottom so it reads as "app-level" rather than another destination
          in the middle of the list. */}
      <div className="border-t border-border p-3">
        <SidebarNavLink
          href={SETTINGS_LINK.href}
          label={SETTINGS_LINK.label}
          icon={SETTINGS_LINK.icon}
          active={currentPage === "settings"}
        />
      </div>
    </aside>
  );
}
