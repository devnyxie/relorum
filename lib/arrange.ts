// Geometry for lists and galleries whose items are arranged by dragging.

export interface Grid {
  columns: number;
  width: number;
  gapX: number;
  gapY: number;
  // Every row this tall, whatever its items' own heights.
  rowHeight?: number;
}

export interface Slot {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Arrangement {
  slots: Map<string, Slot>;
  height: number;
}

export const columnWidth = ({ columns, width, gapX }: Grid) => Math.max(0, (width - gapX * (columns - 1)) / columns);

// Columns filled in turn, not shortest-first, so the order still reads left
// to right, row by row.
export function arrange(order: string[], heights: ReadonlyMap<string, number>, grid: Grid): Arrangement {
  const width = columnWidth(grid);
  const bottoms = Array<number>(grid.columns).fill(0);
  const slots = new Map<string, Slot>();
  order.forEach((id, i) => {
    const c = i % grid.columns;
    const height = grid.rowHeight ?? heights.get(id) ?? 0;
    slots.set(id, { x: c * (width + grid.gapX), y: bottoms[c], width, height });
    bottoms[c] += height + grid.gapY;
  });
  return { slots, height: Math.max(0, ...bottoms.map((b) => b - grid.gapY)) };
}

// The item whose slot is under a point. Past a column's end that's the last
// item of all, so there's always a way to drag to the bottom.
export function itemAt(point: { x: number; y: number }, order: string[], { slots }: Arrangement, grid: Grid): string | null {
  const stride = columnWidth(grid) + grid.gapX;
  const column = Math.min(grid.columns - 1, Math.max(0, Math.floor(point.x / stride)));
  const inColumn = order.filter((_, i) => i % grid.columns === column);
  const hit = inColumn.find((id) => {
    const slot = slots.get(id)!;
    return point.y < slot.y + slot.height + grid.gapY;
  });
  return hit ?? order.at(-1) ?? null;
}

export function moveTo(order: string[], id: string, index: number): string[] {
  const next = order.filter((other) => other !== id);
  next.splice(index, 0, id);
  return next;
}

// The same columns as equal square tiles: rows that line up, so it's plain
// where an item would land.
export function tidy(grid: Grid): Grid {
  return { ...grid, gapY: grid.gapX, rowHeight: columnWidth(grid) };
}

export interface Crop {
  scale: number;
  // What's cut off each side of the picture, before scaling.
  x: number;
  y: number;
}

// The middle square of a picture, scaled to fill a tile.
export function cropToTile(width: number, height: number): Crop {
  const side = Math.min(width, height);
  return { scale: side ? width / side : 1, x: (width - side) / 2, y: (height - side) / 2 };
}

// Where a point held on a picture ends up on its tile, kept off the edges.
export function gripOnTile(grip: { x: number; y: number }, crop: Crop, tile: number): { x: number; y: number } {
  const within = (v: number) => Math.min(tile * 0.85, Math.max(tile * 0.15, v));
  return { x: within((grip.x - crop.x) * crop.scale), y: within((grip.y - crop.y) * crop.scale) };
}
