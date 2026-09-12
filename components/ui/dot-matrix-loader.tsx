"use client";

import { cn } from "@/lib/utils";

// The app's one loading motif, modeled on the "Dot Square Spiral" loader
// from dotmatrix.zzzzshawn.cloud - a 3x3 grid pulsing in spiral order.
// Reimplemented from scratch rather than pulled in via that project's shadcn
// registry: the original ships a whole pattern/phase/animation-resolver
// framework for swapping between 50+ loader shapes, which is machinery this
// app has no use for since it only needs this one shape everywhere it loads.
const SPIRAL_ORDER = [0, 1, 2, 5, 8, 7, 6, 3, 4];
const STEP_DELAY_MS = 90;

const DOT_DELAYS = SPIRAL_ORDER.reduce<number[]>((delays, dotIndex, step) => {
  delays[dotIndex] = step * STEP_DELAY_MS;
  return delays;
}, new Array(9).fill(0));

export function DotMatrixLoader({
  size = 28,
  className,
}: {
  size?: number;
  className?: string;
}) {
  const dotSize = size * 0.22;
  const gap = size * 0.17;

  return (
    <div
      role="status"
      aria-label="Loading"
      className={cn("grid shrink-0", className)}
      style={{ width: size, height: size, gridTemplateColumns: "repeat(3, 1fr)", gap }}
    >
      {DOT_DELAYS.map((delay, i) => (
        <span
          key={i}
          aria-hidden="true"
          className="dmx-dot rounded-[2px] bg-current"
          style={{ width: dotSize, height: dotSize, animationDelay: `${delay}ms` }}
        />
      ))}
    </div>
  );
}
