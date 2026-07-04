"use client";

import Link from "next/link";
import { Repeat, Plus, CalendarDays, LayoutGrid } from "lucide-react";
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

export function Sidebar({
  items,
  cursor,
  filter,
  currentPage,
  onSelectDay,
  onSelectItem,
  onFilter,
  onAdd,
}: {
  items: Item[];
  cursor: Date;
  filter: string | null;
  currentPage: "calendar" | "overview";
  onSelectDay: (d: Date) => void;
  onSelectItem: (id: string) => void;
  onFilter: (c: string | null) => void;
  onAdd: () => void;
}) {
  const next = upcoming(items, 6);
  const counts = categoryCounts(items);

  return (
    <aside className="flex h-full w-55 shrink-0 flex-col border-r border-border bg-surface">
      {/* Brand */}
      <div className="flex items-center gap-2 px-5 pb-4 pt-5">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-card">
          <Repeat className="h-3.5 w-3.5 text-muted-foreground" />
        </span>
        <span className="text-[15px] font-medium tracking-tight text-muted-foreground">
          JinseiLoop
        </span>
      </div>

      {/* Top-level destination toggle */}
      <div className="px-4 pb-4">
        <div className="flex items-center rounded-md border border-border p-0.5">
          {(
            [
              {
                key: "calendar",
                label: "Calendar",
                icon: CalendarDays,
                href: "/",
              },
              {
                key: "overview",
                label: "Overview",
                icon: LayoutGrid,
                href: "/overview",
              },
            ] as const
          ).map(({ key, label, icon: Icon, href }) => {
            const active = currentPage === key;
            return (
              <Link
                key={key}
                href={href}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 rounded-[5px] py-1.5 text-[12px] transition-colors",
                  active
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </Link>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-hidden px-4">
        {currentPage === "calendar" && (
          <>
            {/* Mini calendar */}
            <MiniCalendar
              items={items}
              selectedDay={cursor}
              onSelectDay={onSelectDay}
            />

            {/* Upcoming */}
            <div className="mt-6">
              <h2 className="px-1 text-[11px] font-medium uppercase tracking-widest text-faint">
                Upcoming
              </h2>
              <ul className="mt-2 flex flex-col gap-0.5">
                {next.map((item) => {
                  const rel = relativeLabel(item.predictedNext);
                  const isSoon = rel === "today" || rel === "tomorrow";
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => onSelectItem(item.id)}
                        className="group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-card"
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

        {/* Categories */}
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
      </div>

      {/* Add item */}
      <div className="p-4">
        <button
          type="button"
          onClick={onAdd}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-border py-2 text-[13px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
        >
          <Plus className="h-3.5 w-3.5" />
          Add item
        </button>
      </div>
    </aside>
  );
}
