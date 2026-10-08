"use client";

import { type Item, type Tag, UNTAGGED, formatWholePrice, tagColorVar, tagSummaries } from "@/lib/domain";
import { cn } from "@/lib/utils";

// The Tracked page's filter: one chip per tag with what its items cost a
// month, so "Car: 640 zł" is answered right where you filter by it.
// Totals come from every item, not just the visible ones, so they don't
// change as you switch between tags.
export function TagFilterBar({
  tags,
  items,
  currency,
  filter,
  onFilter,
}: {
  tags: Tag[];
  items: Item[];
  currency: string;
  filter: string | null;
  onFilter: (filter: string | null) => void;
}) {
  const summaries = tagSummaries(items);
  const used = tags.filter((t) => summaries.has(t.id));
  if (used.length === 0) return null;

  const options: { key: string | null; label: string; color?: string }[] = [
    { key: null, label: "All" },
    ...used.map((t) => ({ key: t.id, label: t.name, color: tagColorVar(t.color) })),
    ...(summaries.has(UNTAGGED) ? [{ key: UNTAGGED, label: "Untagged" }] : []),
  ];

  return (
    <div
      role="group"
      aria-label="Filter by tag"
      className="-mx-6 -my-1 flex gap-2 overflow-x-auto px-6 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {options.map(({ key, label, color }) => {
        const active = filter === key;
        const summary = summaries.get(key);
        return (
          <button
            key={key ?? "all"}
            type="button"
            aria-pressed={active}
            onClick={() => onFilter(active && key !== null ? null : key)}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              active ? "border-transparent bg-card ring-1 ring-foreground/15" : "border-border hover:bg-card/60",
            )}
          >
            {color && <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: color }} />}
            <span className={cn("text-footnote", active ? "text-foreground" : "text-muted-foreground")}>{label}</span>
            {summary && summary.monthly > 0 && (
              <span className="text-caption tabular-nums text-faint">{formatWholePrice(summary.monthly, currency)}/mo</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
