"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus,
  Home,
  LayoutGrid,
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
import { type Item, CATEGORIES, categoryCounts } from "@/lib/jinsei";
import { cn } from "@/lib/utils";
import { MiniCalendar } from "./mini-calendar";
import { IconTooltip } from "@/components/ui/tooltip";

export type Page = "home" | "items" | "calendar" | "expenses" | "settings";

const NAV: { key: Page; label: string; icon: typeof Home; href: string }[] = [
  { key: "home", label: "Home", icon: Home, href: "/" },
  { key: "items", label: "Items", icon: LayoutGrid, href: "/items" },
  { key: "calendar", label: "Calendar", icon: CalendarDays, href: "/calendar" },
  { key: "expenses", label: "Expenses", icon: Receipt, href: "/expenses" },
  { key: "settings", label: "Settings", icon: Settings, href: "/settings" },
];

// One icon per category id - purely visual, gives the category list the
// same icon+label treatment the primary nav already has instead of leaving
// it as plain text rows.
const CATEGORY_ICONS: Record<string, typeof Home> = {
  household: ShoppingBasket,
  health: HeartPulse,
  digital: Smartphone,
  home: Wrench,
  finance: Landmark,
  transport: Car,
};

const COLLAPSED_KEY = "jinsei:sidebar-collapsed";

export function Sidebar({
  items,
  cursor,
  filter,
  currentPage,
  onSelectDay,
  onFilter,
  onAdd,
  onOpenPalette,
}: {
  items: Item[];
  cursor: Date;
  filter: string | null;
  currentPage: Page;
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
          className="mb-4 flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
        >
          <PanelLeftOpen className="h-4.5 w-4.5" />
        </IconTooltip>

        <nav className="flex flex-col gap-1">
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
                      "flex h-9 w-9 items-center justify-center rounded-md transition-colors",
                      active
                        ? "bg-card text-foreground"
                        : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
                    )}
                  />
                }
              >
                <Icon className="h-4.5 w-4.5" />
              </IconTooltip>
            );
          })}
        </nav>

        <div className="flex-1" />

        <div className="flex flex-col gap-1.5">
          <IconTooltip
            label="Search (⌘K)"
            onClick={onOpenPalette}
            className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
          >
            <Command className="h-4.5 w-4.5" />
          </IconTooltip>
          <IconTooltip
            label="Add item"
            onClick={onAdd}
            className="flex h-9 w-9 items-center justify-center rounded-md bg-accent text-accent-foreground transition-opacity hover:opacity-90"
          >
            <Plus className="h-4.5 w-4.5" />
          </IconTooltip>
        </div>
      </aside>
    );
  }

  return (
    <aside className="flex h-full w-56 shrink-0 flex-col border-r border-border bg-surface">
      {/* Brand */}
      <div className="flex items-center gap-2 px-5 pb-4 pt-5">
        <img src="/icon-light.svg" alt="" className="size-6" />
        <span className="text-[15px] font-medium tracking-tight text-muted-foreground">
          JinseiLoop
        </span>
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label="Collapse sidebar"
          className="ml-auto rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      {/* Primary nav */}
      <nav className="flex flex-col gap-0.5 px-3 pb-4">
        {NAV.map(({ key, label, icon: Icon, href }) => {
          const active = currentPage === key;
          return (
            <Link
              key={key}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                active
                  ? "bg-card text-foreground"
                  : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="flex-1 overflow-y-auto px-4">
        {showMiniCalendar && (
          <MiniCalendar
            items={items}
            selectedDay={cursor}
            onSelectDay={onSelectDay}
          />
        )}

        {showCategories && (
          <div className="mt-6">
            <h2 className="px-1 text-[11px] font-medium uppercase tracking-widest text-faint">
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
                          "flex-1 truncate text-[13px]",
                          active ? "text-foreground" : "text-muted-foreground",
                        )}
                      >
                        {cat.name}
                      </span>
                      <span className="shrink-0 text-[11px] tabular-nums text-faint">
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
                className="mt-1.5 px-2 text-[11px] text-accent/80 transition-colors hover:text-accent"
              >
                Clear filter
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bottom actions */}
      <div className="flex flex-col gap-2 p-4">
        <button
          type="button"
          onClick={onOpenPalette}
          className="flex w-full items-center justify-between rounded-md border border-border px-3 py-1.5 text-[12px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
        >
          <span className="flex items-center gap-1.5">
            <Command className="h-3.5 w-3.5" />
            Search
          </span>
          <span className="rounded border border-border px-1 text-[10px] text-faint">
            ⌘K
          </span>
        </button>
        <button
          type="button"
          onClick={onAdd}
          className="flex w-full items-center justify-center gap-1.5 rounded-md bg-accent py-2 text-[13px] font-medium text-accent-foreground transition-opacity hover:opacity-90"
        >
          <Plus className="h-3.5 w-3.5" />
          Add item
        </button>
      </div>
    </aside>
  );
}
