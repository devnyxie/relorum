"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { type Item, type Tag, formatWholePrice, tagSummaries } from "@/lib/domain";
import { type PaletteColor, paletteVar } from "@/lib/palette";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TagCreateForm } from "./tag-edit-form";

// The Tracked page's filter: one chip per tag with what its items cost a
// month, so "Car: 640 zł" is answered right where you filter by it.
// Totals come from every item, not just the visible ones, so they don't
// change as you switch between tags. Ends in "New tag", so tags can be made
// where they're used.
export function TagFilterBar({
  tags,
  items,
  currency,
  filter,
  onFilter,
  onCreateTag,
  action,
}: {
  tags: Tag[];
  items: Item[];
  currency: string;
  filter: string | null;
  onFilter: (filter: string | null) => void;
  onCreateTag: (name: string, color?: PaletteColor) => Promise<boolean>;
  // Stays put at the row's end while the chips scroll.
  action?: React.ReactNode;
}) {
  const summaries = tagSummaries(items, currency);
  const options: { key: string | null; label: string; color?: string }[] =
    tags.length === 0
      ? []
      : [
          { key: null, label: "All" },
          // Biggest monthly cost first; unused tags (no total yet) last.
          ...tags
            .toSorted((a, b) => (summaries.get(b.id)?.monthly ?? -1) - (summaries.get(a.id)?.monthly ?? -1))
            .map((t) => ({ key: t.id, label: t.name, color: paletteVar(t.color) })),
        ];

  const chips = (
    <div
      role="group"
      aria-label="Filter by tag"
      className={cn(
        "-my-1 flex gap-2 overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        // Beside an action the chips wrap where there's a pointer to see them all;
        // touch screens keep the swipeable row.
        action ? "-ml-6 min-w-0 flex-1 pl-6 md:ml-0 md:flex-wrap md:overflow-visible md:pl-0" : "-mx-6 px-6",
      )}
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
              <span className="text-caption tabular-nums text-faint">
                {summary.converted && "≈ "}
                {formatWholePrice(summary.monthly, currency)}/mo
              </span>
            )}
          </button>
        );
      })}
      <NewTagChip onCreate={onCreateTag} />
    </div>
  );
  if (!action) return chips;
  return (
    <div className="flex items-center gap-3 md:items-start">
      {chips}
      {action}
    </div>
  );
}

function NewTagChip({ onCreate }: { onCreate: (name: string, color?: PaletteColor) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="flex shrink-0 items-center gap-1.5 rounded-full border border-dashed border-border px-3 py-1.5 text-footnote text-muted-foreground outline-none transition-colors hover:bg-card/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        <Plus className="size-3.5" aria-hidden />
        New tag
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64">
        <TagCreateForm
          onCreate={async (name, color) => {
            const created = await onCreate(name, color);
            if (created) setOpen(false);
            return created;
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
