"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { X as XIcon } from "lucide-react";
import { customIconUrl, type CustomIcon } from "@/lib/items-api";
import type { IconCatalogItem } from "@/lib/icon-map";
import { cn } from "@/lib/utils";

type Cell =
  | { kind: "header"; label: string }
  | { kind: "custom"; icon: CustomIcon }
  | { kind: "catalog"; item: IconCatalogItem };

const COLS = 8;

// The searchable, keyboard-navigable icon grid - genuinely new interaction
// for this app (command-palette.tsx's search+list pattern is the closest
// precedent, but it's list-based and click-only with no arrow-key nav).
// Section headers are real row-spanning cells, not decoration bolted on
// after the fact - "Your icons" (if any) first, then one section per item
// category (see lib/icon-map.ts's getIconCatalog). Auto/Upload live in
// IconPickerModal's own toolbar, not in this grid, so they never read as
// "random items in the list."
//
// Roving tabindex over only the *selectable* cells (headers are never
// focusable): activePos indexes into `selectableIndices`, not into `cells`
// directly, so Left/Right always land on an adjacent real icon regardless
// of where headers fall. Up/Down move by COLS positions in that same
// selectable-only list - an approximation of "one visual row" that can be
// slightly off right after a section boundary (a header can shift a
// section's first row shorter than 8), a deliberately accepted rough edge
// rather than the header-aware 2D layout math needed to make it exact.
export function IconPickerGrid({
  sections,
  customIcons,
  currentIconKey,
  currentCustomIconId,
  onSelectCatalog,
  onSelectCustom,
  onDeleteCustom,
}: {
  sections: { section: string; items: IconCatalogItem[] }[];
  customIcons: CustomIcon[];
  currentIconKey?: string;
  currentCustomIconId?: string;
  onSelectCatalog: (key: string) => void;
  onSelectCustom: (id: string) => void;
  onDeleteCustom: (id: string) => void;
}) {
  const cellRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [activePos, setActivePos] = useState(0);

  const cells: Cell[] = useMemo(() => {
    const out: Cell[] = [];
    if (customIcons.length > 0) {
      out.push({ kind: "header", label: "Your icons" });
      for (const icon of customIcons) out.push({ kind: "custom", icon });
    }
    for (const s of sections) {
      if (s.items.length === 0) continue;
      out.push({ kind: "header", label: s.section });
      for (const item of s.items) out.push({ kind: "catalog", item });
    }
    return out;
  }, [sections, customIcons]);

  const selectableIndices = useMemo(
    () => cells.reduce<number[]>((acc, c, i) => (c.kind === "header" ? acc : (acc.push(i), acc)), []),
    [cells],
  );

  useEffect(() => {
    if (activePos >= selectableIndices.length) setActivePos(0);
  }, [selectableIndices.length, activePos]);

  function moveTo(pos: number) {
    const clamped = Math.max(0, Math.min(selectableIndices.length - 1, pos));
    setActivePos(clamped);
    cellRefs.current[selectableIndices[clamped]]?.focus();
  }

  function activate(cell: Cell) {
    if (cell.kind === "custom") onSelectCustom(cell.icon.id);
    else if (cell.kind === "catalog") onSelectCatalog(cell.item.key);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    switch (e.key) {
      case "ArrowRight":
        moveTo(activePos + 1);
        e.preventDefault();
        break;
      case "ArrowLeft":
        moveTo(activePos - 1);
        e.preventDefault();
        break;
      case "ArrowDown":
        moveTo(activePos + COLS);
        e.preventDefault();
        break;
      case "ArrowUp":
        moveTo(activePos - COLS);
        e.preventDefault();
        break;
      case "Enter":
        if (selectableIndices.length > 0) activate(cells[selectableIndices[activePos]]);
        e.preventDefault();
        break;
    }
  }

  return (
    <div
      role="grid"
      aria-label="Icon picker"
      onKeyDown={handleKeyDown}
      className="grid min-h-0 flex-1 auto-rows-min grid-cols-8 gap-2 overflow-y-auto p-1"
    >
      {cells.map((cell, i) => {
        if (cell.kind === "header") {
          return (
            <div
              key={`header-${cell.label}`}
              className="col-span-full mt-2 px-1 pb-0.5 text-[11px] font-medium tracking-wide text-muted-foreground first:mt-0"
            >
              {cell.label}
            </div>
          );
        }

        const isCurrent =
          (cell.kind === "catalog" && cell.item.key === currentIconKey) ||
          (cell.kind === "custom" && cell.icon.id === currentCustomIconId);
        const isActive = selectableIndices[activePos] === i;

        return (
          <button
            key={cell.kind === "custom" ? cell.icon.id : cell.item.key}
            ref={(el) => {
              cellRefs.current[i] = el;
            }}
            type="button"
            tabIndex={isActive ? 0 : -1}
            aria-selected={isCurrent}
            aria-label={cell.kind === "catalog" ? cell.item.label : "Your uploaded icon"}
            onFocus={() => setActivePos(selectableIndices.indexOf(i))}
            onClick={() => activate(cell)}
            className={cn(
              "group relative flex h-11 w-11 items-center justify-center rounded-lg border border-transparent transition-all hover:border-border hover:bg-raised active:scale-[0.94]",
              isCurrent && "border-accent bg-accent/10",
            )}
          >
            {cell.kind === "custom" && (
              <>
                <img
                  src={customIconUrl(cell.icon.id)}
                  alt=""
                  className="h-full w-full rounded-md object-contain p-1"
                />
                <span
                  role="button"
                  aria-label="Delete this icon"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteCustom(cell.icon.id);
                  }}
                  className="absolute -top-1 -right-1 hidden h-4 w-4 items-center justify-center rounded-full bg-destructive text-white group-hover:flex"
                >
                  <XIcon className="h-2.5 w-2.5" />
                </span>
              </>
            )}
            {cell.kind === "catalog" &&
              (cell.item.resolved.kind === "brand" ? (
                <cell.item.resolved.Icon color="default" size={18} />
              ) : (
                <cell.item.resolved.Icon size={18} />
              ))}
          </button>
        );
      })}
    </div>
  );
}
