"use client";

import { Children, useEffect } from "react";
import { cn } from "@/lib/utils";
import { ArrowButton } from "./arrow-button";
import { useSideScroll } from "./use-side-scroll";

const ONE_LINE = 4;
const ARROW = "absolute inset-y-0 my-auto pointer-coarse:hidden";

// A narrow card scrolls two lines sideways together; a wide one wraps them all.
export function NameRow({ picked, children }: { picked: string | null; children: React.ReactNode }) {
  const { ref, width, more, measure, scrollBy, dragClass } = useSideScroll();
  const names = Children.toArray(children);
  const half = names.length > ONE_LINE ? Math.ceil(names.length / 2) : names.length;
  const step = width * 0.7;

  // Picked in the month's list, a name can be out of sight.
  useEffect(() => {
    if (picked !== null) reveal(ref.current, ref.current?.querySelector("[aria-pressed=true]"));
  }, [ref, picked]);

  return (
    <div className="relative -mx-2">
      <div
        ref={ref}
        role="group"
        aria-label="Categories"
        onScroll={measure}
        // Tab can jump from one end of a line to the other's start.
        onFocus={(event) => reveal(event.currentTarget, event.target)}
        className={cn(
          "overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] motion-safe:scroll-smooth @[40rem]:overflow-visible",
          // Clear under the arrow, then fading in; a finger needs no arrow.
          "[--clear:2rem] [--full:4rem] pointer-coarse:[--clear:0rem] pointer-coarse:[--full:1.5rem]",
          dragClass,
        )}
        style={more.left || more.right ? { maskImage: fade(more) } : undefined}
      >
        <div className="flex w-max flex-col @[40rem]:w-auto @[40rem]:flex-row @[40rem]:flex-wrap">
          <div className="flex @[40rem]:contents">{names.slice(0, half)}</div>
          <div className="flex @[40rem]:contents">{names.slice(half)}</div>
        </div>
      </div>
      {more.left && <ArrowButton side="left" label="Earlier names" onClick={() => scrollBy(-step)} className={cn(ARROW, "left-0")} />}
      {more.right && <ArrowButton side="right" label="More names" onClick={() => scrollBy(step)} className={cn(ARROW, "right-0")} />}
    </div>
  );
}

// Clear of the fade at the sides.
const EDGE = 24;

function reveal(row: HTMLElement | null, name: Element | null | undefined) {
  if (!row || !name || row.scrollWidth <= row.clientWidth) return;
  const [at, view] = [name.getBoundingClientRect(), row.getBoundingClientRect()];
  if (at.left < view.left + EDGE || at.right > view.right - EDGE) row.scrollBy({ left: at.left + at.width / 2 - view.left - view.width / 2 });
}

function fade({ left, right }: { left: boolean; right: boolean }): string {
  const [from, to] = [left ? "transparent" : "#000", right ? "transparent" : "#000"];
  return `linear-gradient(to right, ${from} var(--clear), #000 var(--full), #000 calc(100% - var(--full)), ${to} calc(100% - var(--clear)))`;
}

export function NameChip({ pressed, faded = false, onClick, children }: { pressed?: boolean; faded?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-footnote whitespace-nowrap text-foreground transition-[opacity,background-color] hover:bg-raised aria-pressed:bg-raised",
        faded && "opacity-60",
      )}
    >
      {children}
    </button>
  );
}
