"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { X as XIcon } from "lucide-react";
import { DynamicIcon } from "lucide-react/dynamic";
import { useVirtualizer } from "@tanstack/react-virtual";
import { customIconUrl, type CustomIcon } from "@/lib/items-api";
import type { IconCatalogItem } from "@/lib/icon-map";
import { cn } from "@/lib/utils";
import { BrandIcon } from "./brand-icon";
import { IconTooltip } from "@/components/ui/tooltip";

type IconCell =
  | { kind: "custom"; icon: CustomIcon }
  | { kind: "catalog"; item: IconCatalogItem };
type Cell = { kind: "header"; label: string } | IconCell;

// A row is either a header (its own full-width row) or up to COLS icon
// cells sharing one row - built once per render from the flat `cells`
// list below, and is what the virtualizer actually measures/mounts. Each
// icons-row cell keeps its `flatIndex` into `cells`, since that's the
// index space `selectableIndices`/refs/keyboard nav all operate in.
type Row =
  | { kind: "header"; label: string }
  | { kind: "icons"; cells: { cell: IconCell; flatIndex: number }[] };

const COLS = 8;
const HEADER_ROW_HEIGHT = 32;
const ICON_ROW_HEIGHT = 52; // 44px button (h-11) + 8px gap

// The searchable, keyboard-navigable icon grid - genuinely new interaction
// for this app (command-palette.tsx's search+list pattern is the closest
// precedent, but it's list-based and click-only with no arrow-key nav).
// Section headers are their own row, not decoration bolted onto a shared
// CSS grid - "Your icons" (if any) first, then one section per category
// (see lib/icon-map.ts). Auto/Upload live in IconPickerModal's own
// toolbar, not in this grid, so they never read as "random items in the
// list."
//
// Virtualized (@tanstack/react-virtual) because the brand catalog is
// ~4,935 entries - rendering every matched cell eagerly doesn't hold up
// at that scale. Only rows scrolled into view are ever mounted.
//
// Roving tabindex over only the *selectable* cells (headers are never
// focusable): activePos indexes into `selectableIndices`, not into `cells`
// directly, so Left/Right always land on an adjacent real icon regardless
// of where headers fall. Up/Down move by COLS positions in that same
// selectable-only list - an approximation of "one visual row" that can be
// slightly off right after a section boundary (a header can shift a
// section's first row shorter than 8), a deliberately accepted rough edge
// rather than the header-aware 2D layout math needed to make it exact.
// Moving focus with a virtualized target that isn't mounted yet is
// two-phase: `moveTo` scrolls the target's row into view, and an effect
// re-attempts the actual `.focus()` call on every virtualizer re-render
// until the button exists in the DOM.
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
  const scrollRef = useRef<HTMLDivElement>(null);
  const cellRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [activePos, setActivePos] = useState(0);
  // Set only by explicit keyboard nav (moveTo) - the search-driven
  // activePos reset below must NOT trigger a DOM focus() call, or the
  // search input would lose focus to a grid cell after every keystroke.
  const pendingFocusRef = useRef(false);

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

  const { rows, cellIndexToRow } = useMemo(() => {
    const rows: Row[] = [];
    const cellIndexToRow: number[] = new Array(cells.length);
    let pending: { cell: IconCell; flatIndex: number }[] = [];

    function flushPending() {
      if (pending.length === 0) return;
      const rowIndex = rows.length;
      rows.push({ kind: "icons", cells: pending });
      for (const p of pending) cellIndexToRow[p.flatIndex] = rowIndex;
      pending = [];
    }

    cells.forEach((cell, flatIndex) => {
      if (cell.kind === "header") {
        flushPending();
        cellIndexToRow[flatIndex] = rows.length;
        rows.push({ kind: "header", label: cell.label });
      } else {
        pending.push({ cell, flatIndex });
        if (pending.length === COLS) flushPending();
      }
    });
    flushPending();

    return { rows, cellIndexToRow };
  }, [cells]);

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (rows[i]?.kind === "header" ? HEADER_ROW_HEIGHT : ICON_ROW_HEIGHT),
    overscan: 6,
  });
  const virtualRows = rowVirtualizer.getVirtualItems();

  useEffect(() => {
    if (activePos >= selectableIndices.length) setActivePos(0);
    rowVirtualizer.scrollToOffset(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectableIndices.length]);

  // Retries the actual DOM focus on every virtualizer re-render - if the
  // target row wasn't mounted yet when moveTo scrolled to it, this picks
  // it up the moment it mounts, with no manual "wait for mount" bookkeeping.
  // Gated on pendingFocusRef so this never fires for a non-keyboard-nav
  // activePos change (e.g. the search-reset effect above).
  useEffect(() => {
    if (!pendingFocusRef.current || selectableIndices.length === 0) return;
    const flatIdx = selectableIndices[activePos];
    const el = cellRefs.current[flatIdx];
    if (el) {
      el.focus();
      pendingFocusRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePos, virtualRows]);

  function moveTo(pos: number) {
    const clamped = Math.max(0, Math.min(selectableIndices.length - 1, pos));
    setActivePos(clamped);
    pendingFocusRef.current = true;
    const flatIdx = selectableIndices[clamped];
    rowVirtualizer.scrollToIndex(cellIndexToRow[flatIdx], { align: "auto" });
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

  function renderCell({ cell, flatIndex }: { cell: IconCell; flatIndex: number }) {
    const isCurrent =
      (cell.kind === "catalog" && cell.item.key === currentIconKey) ||
      (cell.kind === "custom" && cell.icon.id === currentCustomIconId);
    const isActive = selectableIndices[activePos] === flatIndex;

    const button = (
      <button
        key={cell.kind === "custom" ? cell.icon.id : cell.item.key}
        ref={(el) => {
          cellRefs.current[flatIndex] = el;
        }}
        type="button"
        tabIndex={isActive ? 0 : -1}
        aria-selected={isCurrent}
        aria-label={cell.kind === "catalog" ? cell.item.label : "Your uploaded icon"}
        onFocus={() => setActivePos(selectableIndices.indexOf(flatIndex))}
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
          (cell.item.resolved.kind === "brand-svg" ? (
            <BrandIcon slug={cell.item.resolved.slug} hasDarkVariant={cell.item.resolved.hasDarkVariant} size="md" />
          ) : cell.item.resolved.kind === "lucide-dynamic" ? (
            <DynamicIcon name={cell.item.resolved.name} size={18} />
          ) : cell.item.resolved.kind === "emoji" ? (
            // Never actually produced by getGenericIconCatalog/the brand
            // catalog (the picker's own Emoji tab renders separately, not
            // through this grid) - only here so ResolvedIcon's union stays
            // exhaustively handled.
            <span className="text-[16px] leading-none">{cell.item.resolved.emoji}</span>
          ) : (
            <cell.item.resolved.Icon size={18} />
          ))}
      </button>
    );

    if (cell.kind === "catalog") {
      return (
        <IconTooltip key={cell.item.key} label={cell.item.label} side="top" render={button}>
          {null}
        </IconTooltip>
      );
    }
    return button;
  }

  return (
    <div
      ref={scrollRef}
      role="grid"
      aria-label="Icon picker"
      onKeyDown={handleKeyDown}
      className="min-h-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto p-1"
    >
      <div style={{ height: rowVirtualizer.getTotalSize(), position: "relative", width: "100%" }}>
        {virtualRows.map((virtualRow) => {
          const row = rows[virtualRow.index];
          return (
            <div
              key={virtualRow.key}
              ref={rowVirtualizer.measureElement}
              data-index={virtualRow.index}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${virtualRow.start}px)`,
              }}
            >
              {row.kind === "header" ? (
                <div className="mt-2 px-1 pb-0.5 text-[11px] font-medium tracking-wide text-muted-foreground first:mt-0">
                  {row.label}
                </div>
              ) : (
                <div className="grid grid-cols-8 gap-2 pb-2">
                  {row.cells.map(renderCell)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
