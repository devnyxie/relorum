"use client";

import Link from "next/link";
import { Plus, Home, LayoutGrid, CalendarDays, Settings, Command } from "lucide-react";
import {
  type Item,
  CATEGORIES,
  TYPE_META,
  relativeLabel,
  upcoming,
  categoryCounts,
} from "@/lib/jinsei";
import { cn } from "@/lib/utils";
import { MiniCalendar } from "./mini-calendar";

export type Page = "home" | "items" | "calendar" | "settings";

const NAV: { key: Page; label: string; icon: typeof Home; href: string }[] = [
  { key: "home", label: "Home", icon: Home, href: "/" },
  { key: "items", label: "Items", icon: LayoutGrid, href: "/items" },
  { key: "calendar", label: "Calendar", icon: CalendarDays, href: "/calendar" },
  { key: "settings", label: "Settings", icon: Settings, href: "/settings" },
];

export function Sidebar({
  items,
  cursor,
  filter,
  currentPage,
  selectedId,
  onSelectDay,
  onSelectItem,
  onFilter,
  onAdd,
  onOpenPalette,
}: {
  items: Item[];
  cursor?: Date;
  filter: string | null;
  currentPage: Page;
  selectedId?: string | null;
  onSelectDay?: (d: Date) => void;
  onSelectItem: (id: string) => void;
  onFilter: (c: string | null) => void;
  onAdd: () => void;
  onOpenPalette: () => void;
}) {
  const next = upcoming(items, 6);
  const counts = categoryCounts(items);
  const showCalendarWidgets = currentPage === "calendar" && cursor && onSelectDay;
  const showCategories = currentPage !== "settings";

  return (
    <aside className="flex h-full w-56 shrink-0 flex-col border-r border-border bg-surface">
      {/* Brand */}
      <div className="flex items-center gap-2 px-5 pb-4 pt-5">
        <img src="/icon-light.svg" alt="" className="size-6" />
        <span className="text-[15px] font-medium tracking-tight text-muted-foreground">
          JinseiLoop
        </span>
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
        {showCalendarWidgets && (
          <>
            <MiniCalendar
              items={items}
              selectedDay={cursor!}
              onSelectDay={onSelectDay!}
            />

            <div className="mt-6">
              <h2 className="px-1 text-[11px] font-medium uppercase tracking-widest text-faint">
                Upcoming
              </h2>
              <ul className="mt-2 flex flex-col gap-0.5">
                {next.map((item) => {
                  const rel = relativeLabel(item.predictedNext);
                  const isSoon = rel === "today" || rel === "tomorrow";
                  const active = item.id === selectedId;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => onSelectItem(item.id)}
                        className={cn(
                          "group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-card",
                          active && "bg-card ring-1 ring-inset ring-accent/50",
                        )}
                      >
                        <span
                          className={cn(
                            "h-1.5 w-1.5 shrink-0 rounded-full",
                            TYPE_META[item.type].dotClass,
                          )}
                        />
                        <span className="flex-1 truncate text-[13px] text-foreground">
                          {item.name}
                        </span>
                        <span
                          className={cn(
                            "shrink-0 text-[11px] tabular-nums",
                            isSoon ? "text-accent" : "text-muted-foreground",
                          )}
                        >
                          {rel}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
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
                return (
                  <li key={cat.id}>
                    <button
                      type="button"
                      onClick={() => onFilter(active ? null : cat.name)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-md border-l-2 py-1.5 pl-2 pr-2 text-left transition-colors hover:bg-card",
                        active ? "border-accent bg-card" : "border-transparent",
                      )}
                    >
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
