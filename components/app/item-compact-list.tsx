"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { type Item, TODAY, diffDays, fromISO, scheduleDate } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { ItemRow } from "./item-list";

const SOON_WINDOW_DAYS = 7;

const GROUPS = [
  { key: "overdue", label: "Overdue", has: (days: number) => days < 0 },
  { key: "soon", label: "Next 7 days", has: (days: number) => days >= 0 && days <= SOON_WINDOW_DAYS },
  { key: "later", label: "Later", has: (days: number) => days > SOON_WINDOW_DAYS },
] as const;

// Cancelled subscriptions still ending sit by the day they end.
function groupByDue(items: Item[]): { key: string; label?: string; items: Item[] }[] {
  const dated = items.map((item) => ({ item, days: diffDays(fromISO(scheduleDate(item)!), TODAY) }));
  return GROUPS.map((g) => ({
    key: g.key,
    label: g.label,
    items: dated.filter((d) => g.has(d.days)).map((d) => d.item),
  })).filter((g) => g.items.length > 0);
}

// One row per item in an inset group, most urgent first. Groups
// only make sense while the list is ordered by due date. Inactive
// subscriptions leave the list for a collapsed group at the bottom.
export function ItemCompactList({
  items,
  selectedId,
  grouped,
}: {
  items: Item[];
  selectedId?: string | null;
  grouped: boolean;
}) {
  const current = items.filter((item) => item.lifecycle !== "inactive");
  const inactive = items.filter((item) => item.lifecycle === "inactive");
  const groups = grouped ? groupByDue(current) : [{ key: "all", items: current }];

  return (
    <div className="flex flex-col gap-6">
      {groups.map((group) => (
        <section key={group.key} className="flex flex-col gap-2">
          {group.label && (
            <h2 className="px-1 text-caption2 font-medium uppercase tracking-widest text-faint">{group.label}</h2>
          )}
          <ItemGroup items={group.items} selectedId={selectedId} />
        </section>
      ))}
      {inactive.length > 0 && <InactiveGroup items={inactive} selectedId={selectedId} />}
    </div>
  );
}

function ItemGroup({ items, selectedId }: { items: Item[]; selectedId?: string | null }) {
  return (
    <ul className="overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
      {items.map((item) => (
        <ItemRow key={item.id} item={item} selected={item.id === selectedId} />
      ))}
    </ul>
  );
}

function InactiveGroup({ items, selectedId }: { items: Item[]; selectedId?: string | null }) {
  // Opens by itself when the open item is in it, so the selection is visible.
  const [open, setOpen] = useState(false);
  const expanded = open || items.some((item) => item.id === selectedId);
  return (
    <section className="flex flex-col gap-2">
      <h2>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setOpen(!expanded)}
          className="flex min-h-11 w-full items-center gap-1.5 px-1 text-caption2 font-medium uppercase tracking-widest text-faint transition-colors hover:text-muted-foreground"
        >
          <ChevronRight className={cn("size-3.5 transition-transform", expanded && "rotate-90")} aria-hidden />
          Inactive
          <span className="ml-auto tabular-nums">{items.length}</span>
        </button>
      </h2>
      {expanded && <ItemGroup items={items} selectedId={selectedId} />}
    </section>
  );
}
