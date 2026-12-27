"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { arrange, columnWidth, cropToTile, gripOnTile, itemAt, moveTo, tidy, type Arrangement, type Grid, type Slot } from "@/lib/arrange";
import { cn } from "@/lib/utils";
import { pullAtEdge, scrollerOf } from "@/lib/edge-scroll";

const HOLD_MS = 350;
const HOLD_SLOP = 10;
const MOUSE_SLOP = 6;
// As long as GLIDE, and a little to spare.
const SETTLE_MS = 480;
const GLIDE = "duration-450 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none";
const GRIP_MS = 70;
const TILE_RADIUS = 16;
const REVEAL_MARGIN = 16;

// Pressing a DRAG_HANDLE lifts its item at once, and arrow keys on it move it.
export const DRAG_HANDLE = { "data-drag-handle": "" };

// The part of an item, at its top, that stands for it as a tile.
export const TILE = { "data-tile": "" };

interface Move {
  id: string;
  order: string[];
  // Reordering nodes cuts their transitions short, so they stay put until
  // the move has settled.
  nodes: string[];
  // How things are laid out while lifted; settling goes back to their own.
  lifted: Grid | null;
}

interface Press {
  id: string;
  x: number;
  y: number;
  grabX: number;
  grabY: number;
  lifted: boolean;
  // Items only make way when the finger enters them, or two of different
  // sizes would keep swapping under it. Undefined until it's first looked up.
  over: string | null | undefined;
  release: () => void;
}

// Items arranged as on an iOS home screen: hold one (or drag it with a mouse)
// and it lifts and follows, while the others slide aside to make room. The
// page around it should clip, or an item held past its edge would widen it.
export function ArrangeBoard({
  ids,
  pinned,
  columnsFor = () => 1,
  gapX = 0,
  gapY = 0,
  tiles = false,
  nameOf,
  onMove,
  renderItem,
  className,
}: {
  ids: string[];
  // How many at the end can't be moved.
  pinned: number;
  columnsFor?: (width: number) => number;
  gapX?: number;
  gapY?: number;
  // Items of different heights become equal tiles while one is moved.
  tiles?: boolean;
  nameOf: (id: string) => string;
  onMove: (id: string, order: string[]) => void;
  renderItem: (id: string, first: boolean) => ReactNode;
  className?: string;
}) {
  const board = useRef<HTMLUListElement>(null);
  const press = useRef<Press | null>(null);
  const settling = useRef<number | undefined>(undefined);
  const refocus = useRef<HTMLElement | null>(null);
  const swallowClick = useRef(false);
  const keepInView = useRef<number | null>(null);
  const minHeight = useRef(0);
  const [width, setWidth] = useState(0);
  const [heights, setHeights] = useState<ReadonlyMap<string, number>>(new Map());
  const [pictures, setPictures] = useState<ReadonlyMap<string, number>>(new Map());
  const [move, setMove] = useState<Move | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const columns = columnsFor(width);
  const ownGrid = useMemo<Grid>(() => ({ columns, width, gapX, gapY }), [columns, width, gapX, gapY]);
  const order = move ? sameItems(move.order, ids) : ids;
  const nodes = move ? sameItems(move.nodes, ids) : ids;
  const grid = move?.lifted ?? ownGrid;
  const tiled = grid.rowHeight;
  const { slots, height } = arrange(order, heights, grid);
  const movable = ids.length - pinned;

  // What the pointer's handlers, which outlive a render, work from.
  const live = useRef({ ids, order, nodes, heights, pictures, grid, ownGrid, movable, onMove, nameOf });
  useLayoutEffect(() => {
    live.current = { ids, order, nodes, heights, pictures, grid, ownGrid, movable, onMove, nameOf };
  });

  function measure() {
    const el = board.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const items = [...el.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !!c.dataset.arrangeId);
    setHeights((prev) => keepIfSame(prev, new Map(items.map((c) => [c.dataset.arrangeId!, c.offsetHeight]))));
    setPictures((prev) =>
      keepIfSame(prev, new Map(items.map((c) => [c.dataset.arrangeId!, c.querySelector<HTMLElement>("[data-tile]")?.offsetHeight ?? c.offsetHeight]))),
    );
  }

  // Measured before paint, so the first frame is already in place.
  const contents = nodes.join();
  useLayoutEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(board.current!);
    for (const child of board.current!.children) observer.observe(child);
    return () => observer.disconnect();
  }, [contents, width]);

  // Set here rather than in render: when the board changes shape, the page
  // scrolls and the items shift by as much, before they glide to their slots.
  useLayoutEffect(() => {
    const el = board.current!;
    if (keepInView.current !== null) {
      el.style.height = `${Math.max(height, el.offsetHeight)}px`;
      scrollUnnoticed(el, keepInView.current);
      keepInView.current = null;
      minHeight.current = move?.lifted ? heightInView(el) : 0;
      if (move && !move.lifted) scrollToSlot(el, slots.get(move.id)!);
    }
    el.style.height = `${Math.max(height, minHeight.current)}px`;
    for (const [id, slot] of slots) {
      const item = itemIn(el, id);
      if (item && !(move?.id === id && move.lifted)) item.style.transform = `translate(${slot.x}px, ${slot.y}px)`;
    }
  });

  useLayoutEffect(() => {
    if (press.current?.lifted) follow(board.current!, press.current);
    if (!move && refocus.current) {
      refocus.current.focus({ preventScroll: true });
      refocus.current.scrollIntoView({ block: "nearest", behavior: "smooth" });
      refocus.current = null;
    }
  }, [move]);

  // React's touch listeners are passive and can't hold the page still.
  useEffect(() => {
    const el = board.current!;
    const holdPage = (e: TouchEvent) => {
      if (press.current?.lifted && e.cancelable) e.preventDefault();
    };
    el.addEventListener("touchmove", holdPage, { passive: false });
    return () => {
      el.removeEventListener("touchmove", holdPage);
      press.current?.release();
      window.clearTimeout(settling.current);
    };
  }, []);

  function makeRoom(p: Press) {
    const { order, heights, grid, movable, nodes } = live.current;
    const origin = board.current!.getBoundingClientRect();
    const point = { x: p.x - origin.left, y: p.y - origin.top };
    const under = (order: string[], at: Arrangement) => itemAt(point, order.slice(0, movable), at, grid);
    const target = under(order, arrange(order, heights, grid));
    const entered = p.over !== undefined && target !== p.over;
    p.over = target;
    if (!entered) return;
    if (!target || target === p.id) return;
    const next = moveTo(order, p.id, order.indexOf(target));
    p.over = under(next, arrange(next, heights, grid));
    live.current.order = next;
    setMove({ id: p.id, order: next, nodes, lifted: grid });
  }

  function settle(id: string, next: string[]) {
    const { ids, nodes, heights, grid, ownGrid, movable, onMove, nameOf } = live.current;
    const by = arrange(next, heights, ownGrid).slots.get(id)!.y - arrange(next, heights, grid).slots.get(id)!.y;
    if (grid !== ownGrid) keepInView.current = by;
    live.current.order = next;
    setMove({ id, order: next, nodes, lifted: null });
    window.clearTimeout(settling.current);
    settling.current = window.setTimeout(() => {
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && board.current && itemIn(board.current, id)?.contains(focused)) refocus.current = focused;
      setMove(null);
    }, SETTLE_MS);
    if (next.indexOf(id) === ids.indexOf(id)) return;
    onMove(id, next);
    setAnnouncement(`${nameOf(id)} moved to ${next.indexOf(id) + 1} of ${movable}`);
  }

  function handlePointerDown(e: PointerEvent<HTMLElement>, id: string) {
    swallowClick.current = false;
    if (e.button !== 0 || press.current) return;
    const { pointerId, clientX: startX, clientY: startY } = e;
    const mouse = e.pointerType === "mouse";
    const item = e.currentTarget;
    let hold: number | undefined;
    let frame = 0;

    const p: Press = {
      id,
      x: startX,
      y: startY,
      grabX: 0,
      grabY: 0,
      lifted: false,
      over: undefined,
      release: () => {
        window.clearTimeout(hold);
        cancelAnimationFrame(frame);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerCancel);
        window.removeEventListener("keydown", onKeyDown, true);
        press.current = null;
      },
    };

    const lift = () => {
      const at = item.getBoundingClientRect();
      p.grabX = startX - at.left;
      p.grabY = startY - at.top;
      p.lifted = true;
      swallowClick.current = true;
      window.clearTimeout(hold);
      window.clearTimeout(settling.current);
      if (!mouse) navigator.vibrate?.(10);
      const { order, nodes, heights, pictures, ownGrid } = live.current;
      const boardTop = board.current!.getBoundingClientRect().top;
      let grip = { x: p.grabX, y: p.grabY };
      let lifted = ownGrid;
      if (tiles) {
        // The tiles form around the finger, as far as scrolling allows.
        const size = columnWidth(ownGrid);
        grip = gripOnTile(grip, cropToTile(size, pictures.get(id) ?? size), size);
        lifted = tidy(ownGrid);
        keepInView.current = arrange(order, heights, lifted).slots.get(id)!.y - (p.y - boardTop - grip.y);
      }
      live.current.grid = lifted;
      setMove({ id, order, nodes, lifted });

      const scroller = scrollerOf(item);
      let last = performance.now();
      const tick = (now: number) => {
        const ms = Math.max(0, now - last);
        const ease = 1 - Math.exp(-ms / GRIP_MS);
        last = now;
        p.grabX += (grip.x - p.grabX) * ease;
        p.grabY += (grip.y - p.grabY) * ease;
        if (scroller) pullAtEdge(scroller, p.y, ms);
        if (board.current) follow(board.current, p);
        makeRoom(p);
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };

    const drop = (next: string[]) => {
      const { lifted } = p;
      p.release();
      if (lifted) settle(id, next);
    };
    const onPointerMove = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      p.x = e.clientX;
      p.y = e.clientY;
      if (p.lifted) return;
      const moved = Math.hypot(p.x - startX, p.y - startY);
      if (mouse && moved > MOUSE_SLOP) lift();
      else if (!mouse && moved > HOLD_SLOP) p.release();
    };
    const onPointerUp = (e: globalThis.PointerEvent) => {
      if (e.pointerId === pointerId) drop(live.current.order);
    };
    const onPointerCancel = (e: globalThis.PointerEvent) => {
      if (e.pointerId === pointerId) drop(live.current.ids);
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || !p.lifted) return;
      e.preventDefault();
      e.stopPropagation();
      drop(live.current.ids);
    };

    press.current = p;
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKeyDown, true);
    if ((e.target as Element).closest("[data-drag-handle]")) lift();
    else if (!mouse) hold = window.setTimeout(lift, HOLD_MS);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLElement>, id: string) {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
    const by = steps[e.key];
    if (!by || press.current || !(e.altKey || (e.target as Element).closest("[data-drag-handle]"))) return;
    e.preventDefault();
    const to = order.indexOf(id) + by;
    if (to >= 0 && to < movable) settle(id, moveTo(order, id, to));
  }

  return (
    <>
      <ul
        ref={board}
        className={cn("relative", className)}
        onClickCapture={(e) => {
          // The click that ends a drag; a key's click has no detail.
          if (!swallowClick.current || e.detail === 0) return;
          swallowClick.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
        onContextMenu={(e) => {
          if (press.current) e.preventDefault();
        }}
        onDragStart={(e) => e.preventDefault()}
      >
        {tiled && move && <LandingSlot {...slots.get(move.id)!} />}
        {nodes.map((id) => {
          const index = order.indexOf(id);
          const canMove = index < movable;
          const moving = move?.id === id;
          const lifted = moving && !!move.lifted;
          return (
            <li
              key={id}
              data-arrange-id={id}
              data-lifted={lifted || undefined}
              style={{ width: columnWidth(grid) }}
              className={cn(
                "group/arrange absolute top-0 left-0",
                canMove && "select-none [-webkit-touch-callout:none]",
                move && "will-change-transform",
                move && !lifted && cn("transition-transform", GLIDE),
                moving && "z-10",
                lifted && "cursor-grabbing **:cursor-grabbing",
              )}
              onPointerDown={canMove ? (e) => handlePointerDown(e, id) : undefined}
              onKeyDown={canMove ? (e) => handleKeyDown(e, id) : undefined}
            >
              <div
                style={tiled ? { transformOrigin: `${tiled / 2}px ${tiled / 2}px` } : undefined}
                className="relative transition-[scale] duration-200 ease-out group-data-lifted/arrange:scale-[1.05] motion-reduce:transition-none"
              >
                {tiles ? (
                  <>
                    {lifted && <span className="absolute top-0 left-0 aspect-square w-full animate-in rounded-2xl shadow-2xl fade-in" />}
                    <div
                      style={tileStyle(tiled, pictures.get(id), heights.get(id))}
                      className={cn("origin-top-left", move && cn("transition-[transform,clip-path]", GLIDE))}
                    >
                      {renderItem(id, index === 0)}
                    </div>
                    {lifted && (
                      <span className="absolute -top-2.5 -left-2.5 flex h-7 min-w-7 animate-in items-center justify-center rounded-full bg-foreground px-2 text-footnote font-semibold tabular-nums text-background shadow-lg fade-in zoom-in-75">
                        {index + 1}
                      </span>
                    )}
                  </>
                ) : (
                  renderItem(id, index === 0)
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <span role="status" className="sr-only">
        {announcement}
      </span>
    </>
  );
}

const itemIn = (board: HTMLElement, id: string) => board.querySelector<HTMLElement>(`[data-arrange-id="${CSS.escape(id)}"]`);

function follow(board: HTMLElement, { id, x, y, grabX, grabY }: Press) {
  const item = itemIn(board, id);
  if (!item) return;
  const origin = board.getBoundingClientRect();
  item.style.transform = `translate(${x - origin.left - grabX}px, ${y - origin.top - grabY}px)`;
}

// An order caught mid-move, brought up to date with what's there now.
function sameItems(order: string[], ids: string[]): string[] {
  return [...order.filter((id) => ids.includes(id)), ...ids.filter((id) => !order.includes(id))];
}

function keepIfSame(prev: ReadonlyMap<string, number>, next: ReadonlyMap<string, number>) {
  return next.size === prev.size && [...next].every(([id, n]) => prev.get(id) === n) ? prev : next;
}

// Where the lifted item would land.
function LandingSlot({ x, y, width, height }: Slot) {
  return (
    <li
      aria-hidden
      style={{ width, height, transform: `translate(${x}px, ${y}px)` }}
      className="absolute top-0 left-0 animate-in rounded-2xl border-2 border-dashed border-foreground/25 bg-raised/60 fade-in"
    />
  );
}

// Cropped and scaled rather than resized: nothing is laid out again, so it
// stays smooth. At rest the clip only spares focus rings: any wider and
// cards would overlap on the way.
function tileStyle(tile: number | undefined, picture = 0, height = 0): CSSProperties {
  if (!tile) return { transform: "translate(0px, 0px) scale(1)", clipPath: `inset(-3px -3px -3px -3px round ${TILE_RADIUS}px)` };
  const { scale, x, y } = cropToTile(tile, picture);
  const side = tile / scale;
  return {
    transform: `translate(${-x * scale}px, ${-y * scale}px) scale(${scale})`,
    clipPath: `inset(${y}px ${x}px ${height - y - side}px ${x}px round ${TILE_RADIUS / scale}px)`,
  };
}

// Scrolls while every item stays where it is on screen, mid-glide or not.
// Not when what's above the board is showing: that would visibly jump.
function scrollUnnoticed(board: HTMLElement, by: number) {
  const scroller = scrollerOf(board);
  if (!scroller) return;
  const above = scroller.getBoundingClientRect().top - board.getBoundingClientRect().top;
  if (above <= 0) return;
  const items = [...board.querySelectorAll<HTMLElement>("[data-arrange-id]")];
  const at = items.map((item) => new DOMMatrix(getComputedStyle(item).transform));
  const before = scroller.scrollTop;
  scroller.scrollTop += Math.max(by, -above);
  const moved = scroller.scrollTop - before;
  items.forEach((item, i) => {
    item.style.transition = "none";
    item.style.transform = `translate(${at[i].m41}px, ${at[i].m42 + moved}px)`;
  });
  void board.offsetHeight;
  for (const item of items) item.style.transition = "";
}

// The least the board can shrink to without the page jumping to its new end.
function heightInView(board: HTMLElement): number {
  const scroller = scrollerOf(board);
  if (!scroller) return 0;
  return board.offsetHeight - (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight);
}

// Alongside the glide, when an item's home is cut off by the page's edge.
function scrollToSlot(board: HTMLElement, { y, height }: Slot) {
  const scroller = scrollerOf(board);
  if (!scroller) return;
  const view = scroller.getBoundingClientRect();
  const top = board.getBoundingClientRect().top + y - REVEAL_MARGIN;
  const below = top + height + 2 * REVEAL_MARGIN - view.bottom;
  const by = top < view.top ? top - view.top : below > 0 ? below : 0;
  if (by) scroller.scrollBy({ top: by, behavior: "smooth" });
}
