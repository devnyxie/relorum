"use client";

import { useCategoryFocus } from "@/components/app/use-category-focus";
import { formatPrice } from "@/lib/domain";
import { formatShare } from "@/lib/chart-format";
import type { CategoryBreakdown, CategorySlice } from "@/lib/category-breakdown";
import { cn } from "@/lib/utils";

export function CategoryDot({ color, className = "size-2" }: { color: string; className?: string }) {
  return <span className={`${className} shrink-0 rounded-full`} style={{ backgroundColor: color }} />;
}

export function SpendHeadline({ total, currency }: { total: number; currency: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-title2 font-semibold tracking-tight tabular-nums text-foreground">
        {formatPrice(total, currency)}
      </span>
      <span className="text-caption text-muted-foreground">Spent this month</span>
    </div>
  );
}

// One cell per percent, largest-remainder rounded; anything spent gets at
// least one so a small category never disappears.
function waffleCells(slices: CategorySlice[], cells = 100): CategorySlice[] {
  const counts = slices.map((s) => Math.max(1, Math.floor(s.share * cells)));
  let left = cells - counts.reduce((a, b) => a + b, 0);
  const byRemainder = slices
    .map((s, i) => ({ i, r: s.share * cells - Math.floor(s.share * cells) }))
    .sort((a, b) => b.r - a.r);
  for (let k = 0; left > 0; k = (k + 1) % slices.length, left--) counts[byRemainder[k].i]++;
  for (let i = 0; left < 0; i = (i + 1) % slices.length) {
    if (counts[i] > 1) {
      counts[i]--;
      left++;
    }
  }
  return slices.flatMap((s, i) => Array<CategorySlice>(counts[i]).fill(s));
}

// A hundred squares, one per percent of the month's spend. Pointing at or
// tapping a category (its squares or its key) swaps the total for it.
export function CategoryWaffle({ breakdown, currency }: { breakdown: CategoryBreakdown; currency: string }) {
  const focus = useCategoryFocus(breakdown.slices);
  const { focused } = focus;
  const hoverWithMouse = (key: string) => (e: React.PointerEvent) => e.pointerType === "mouse" && focus.hover(key);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col" aria-live="polite">
        <span className="text-title2 font-semibold tracking-tight tabular-nums text-foreground">
          {formatPrice(focused?.amount ?? breakdown.total, currency)}
        </span>
        <span className="flex items-center gap-1.5 text-caption text-muted-foreground">
          {focused ? (
            <>
              <CategoryDot color={focused.color} />
              {focused.category} · {formatShare(focused.share)}
            </>
          ) : (
            "Spent this month"
          )}
        </span>
      </div>
      {/* The squares are a mouse/touch shortcut; the key below is the
          accessible control, so they stay out of the tab order. */}
      <div className="grid grid-cols-20 gap-1" onPointerLeave={() => focus.hover(null)}>
        {waffleCells(breakdown.slices).map((cell, i) => (
          <button
            key={i}
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={() => focus.toggle(cell.key)}
            onPointerEnter={hoverWithMouse(cell.key)}
            className={cn(
              "aspect-square cursor-pointer rounded-[3px] transition-[opacity,transform] duration-200",
              focus.isDimmed(cell.key) ? "opacity-20" : focused?.key === cell.key && "scale-110",
            )}
            style={{ backgroundColor: cell.color }}
          />
        ))}
      </div>
      <div className="-mx-2 flex flex-wrap gap-1 text-footnote" onPointerLeave={() => focus.hover(null)}>
        {breakdown.slices.map((s) => (
          <button
            key={s.key}
            type="button"
            aria-pressed={focused?.key === s.key}
            onClick={() => focus.toggle(s.key)}
            onPointerEnter={hoverWithMouse(s.key)}
            className={cn(
              "flex min-h-8 items-center gap-1.5 rounded-full px-2 transition-[opacity,background-color] hover:bg-foreground/6",
              focused?.key === s.key && "bg-foreground/8",
              focus.isDimmed(s.key) && "opacity-40",
            )}
          >
            <CategoryDot color={s.color} />
            <span className="text-foreground">{s.category}</span>
            <span className="tabular-nums text-faint">{formatShare(s.share)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
