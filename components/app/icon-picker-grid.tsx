"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Loader2, Upload } from "lucide-react";
import { DynamicIcon } from "lucide-react/dynamic";
import { useVirtualizer } from "@tanstack/react-virtual";
import { customIconUrl, type CustomIcon } from "@/lib/items-api";
import type { IconCatalogItem } from "@/lib/icon-map";
import type { EmojiCatalogItem } from "@/lib/emoji-catalog";
import { useElementWidth } from "@/lib/use-element-width";
import { cn } from "@/lib/utils";
import { BrandIcon } from "./brand-icon";
import { IconTooltip } from "@/components/ui/tooltip";

export type PickerCell =
  | { kind: "custom"; icon: CustomIcon }
  | { kind: "catalog"; item: IconCatalogItem }
  | { kind: "emoji"; item: EmojiCatalogItem }
  | { kind: "upload"; busy: boolean };
export interface PickerSection {
  label: string;
  cells: PickerCell[];
}

type Row = { kind: "header"; label: string } | { kind: "icons"; cells: { cell: PickerCell; flatIndex: number }[] };

const CELL = 44;
const GAP = 8;
const HEADER_ROW_HEIGHT = 32;
const ICON_ROW_HEIGHT = CELL + GAP;

const cellKey = (cell: PickerCell) =>
  cell.kind === "custom" ? `custom:${cell.icon.id}` : cell.kind === "catalog" ? cell.item.key : cell.kind === "emoji" ? `emoji:${cell.item.emoji}` : "upload";

function cellLabel(cell: PickerCell): string {
  if (cell.kind === "custom") return "Your uploaded icon";
  if (cell.kind === "upload") return "Upload an image";
  return cell.item.label;
}

function CellContent({ cell }: { cell: PickerCell }) {
  switch (cell.kind) {
    case "custom":
      return <img src={customIconUrl(cell.icon.id)} alt="" className="size-full rounded-md object-contain p-1" />;
    case "emoji":
      return <span className="text-title3 leading-none">{cell.item.emoji}</span>;
    case "upload":
      return cell.busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />;
    case "catalog": {
      const r = cell.item.resolved;
      if (r.kind === "brand-svg") return <BrandIcon slug={r.slug} hasDarkVariant={r.hasDarkVariant} size="md" />;
      if (r.kind === "lucide-dynamic") return <DynamicIcon name={r.name} size={18} />;
      if (r.kind === "emoji") return <span className="text-title3 leading-none">{r.emoji}</span>;
      return <r.Icon size={18} />;
    }
  }
}

// One virtualized, keyboard-navigable grid over every section the picker
// shows (the brand catalog alone is ~4,935 entries). Columns follow the
// width it gets, so it fits a phone as well as the desktop dialog.
// Roving tabindex runs over icon cells only, never headers; Up/Down move by
// one row's worth of cells, which can land a little off right after a
// section boundary - an accepted rough edge.
export function IconPickerGrid({
  sections,
  isCurrent,
  onActivate,
}: {
  sections: PickerSection[];
  isCurrent: (cell: PickerCell) => boolean;
  onActivate: (cell: PickerCell) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const cellRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [activePos, setActivePos] = useState(0);
  // Set only by keyboard nav, so typing in the search never moves focus.
  const pendingFocusRef = useRef(false);
  const width = useElementWidth(scrollRef);
  const cols = Math.max(4, Math.floor(((width ?? 8 * ICON_ROW_HEIGHT) + GAP) / ICON_ROW_HEIGHT));

  const { cells, rows, cellIndexToRow } = useMemo(() => {
    const cells: PickerCell[] = [];
    const rows: Row[] = [];
    const cellIndexToRow: number[] = [];
    for (const section of sections) {
      if (!section.cells.length) continue;
      rows.push({ kind: "header", label: section.label });
      for (let i = 0; i < section.cells.length; i += cols) {
        const rowCells = section.cells.slice(i, i + cols).map((cell) => {
          cellIndexToRow[cells.length] = rows.length;
          cells.push(cell);
          return { cell, flatIndex: cells.length - 1 };
        });
        rows.push({ kind: "icons", cells: rowCells });
      }
    }
    return { cells, rows, cellIndexToRow };
  }, [sections, cols]);

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (rows[i]?.kind === "header" ? HEADER_ROW_HEIGHT : ICON_ROW_HEIGHT),
    overscan: 6,
  });
  const virtualRows = rowVirtualizer.getVirtualItems();

  useEffect(() => {
    setActivePos(0);
    rowVirtualizer.scrollToOffset(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections]);

  // Retries focus on every virtualizer render until the target row mounts.
  useEffect(() => {
    if (!pendingFocusRef.current || !cells.length) return;
    const el = cellRefs.current[activePos];
    if (el) {
      el.focus();
      pendingFocusRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePos, virtualRows]);

  function moveTo(pos: number) {
    const clamped = Math.max(0, Math.min(cells.length - 1, pos));
    setActivePos(clamped);
    pendingFocusRef.current = true;
    rowVirtualizer.scrollToIndex(cellIndexToRow[clamped], { align: "auto" });
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (step) {
      moveTo(activePos + step);
      e.preventDefault();
    } else if (e.key === "Enter" && cells.length) {
      onActivate(cells[activePos]);
      e.preventDefault();
    }
  }

  function renderCell({ cell, flatIndex }: { cell: PickerCell; flatIndex: number }) {
    const current = isCurrent(cell);
    const button = (
      <button
        key={cellKey(cell)}
        ref={(el) => {
          cellRefs.current[flatIndex] = el;
        }}
        type="button"
        tabIndex={activePos === flatIndex ? 0 : -1}
        aria-selected={current}
        aria-label={cellLabel(cell)}
        disabled={cell.kind === "upload" && cell.busy}
        onFocus={() => setActivePos(flatIndex)}
        onClick={() => onActivate(cell)}
        className={cn(
          "flex size-11 items-center justify-center rounded-lg border border-transparent outline-none transition-all hover:border-border hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.94]",
          cell.kind === "upload" && "border-dashed border-border text-muted-foreground hover:text-foreground",
          current && "border-accent bg-accent/10",
        )}
      >
        <CellContent cell={cell} />
      </button>
    );
    if (cell.kind === "catalog") {
      return (
        <IconTooltip key={cellKey(cell)} label={cell.item.label} side="top" render={button}>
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
      aria-label="Icons"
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
              style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)` }}
            >
              {row.kind === "header" ? (
                <div className="flex h-8 items-end px-1 pb-1.5 text-caption2 font-medium uppercase tracking-widest text-faint">{row.label}</div>
              ) : (
                <div className="flex gap-2 pb-2">{row.cells.map(renderCell)}</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
