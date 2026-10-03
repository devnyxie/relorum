import {
  type LucideIcon,
  LayoutGrid,
  ShoppingBasket,
  HeartPulse,
  Smartphone,
  Wrench,
  Landmark,
  Car,
} from "lucide-react";
import { type Item, CATEGORIES, categoryCounts } from "@/lib/domain";
import { cn } from "@/lib/utils";

// One icon per category id - purely visual, gives the category list the
// same icon+label treatment the primary nav already has instead of leaving
// it as plain text rows.
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  household: ShoppingBasket,
  health: HeartPulse,
  digital: Smartphone,
  home: Wrench,
  finance: Landmark,
  transport: Car,
};

// The category filter list itself - shared by the desktop sidebar and the
// phone-width filter sheet (components/app/category-filter-sheet.tsx) so
// the two can't drift out of sync.
export function CategoryFilterList({
  items,
  filter,
  onFilter,
}: {
  items: Item[];
  filter: string | null;
  onFilter: (c: string | null) => void;
}) {
  const counts = categoryCounts(items);

  return (
    <div>
      <h2 className="px-1 text-caption2 font-medium uppercase tracking-widest text-faint">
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
                <span className="shrink-0 text-caption2 tabular-nums text-faint">{count}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {filter && (
        <button
          type="button"
          onClick={() => onFilter(null)}
          className="mt-1.5 px-2 text-caption2 text-accent/80 transition-colors hover:text-accent"
        >
          Clear filter
        </button>
      )}
    </div>
  );
}
