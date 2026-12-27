"use client";

import { FLEXIBLE_PART_COLOR, FLEXIBLE_READY_COLOR, type FlexiblePartKey, type FlexibleSum } from "@/lib/flexible-sum";
import { cn } from "@/lib/utils";

const uncovered = (color: string) => `color-mix(in oklab, ${color} 25%, transparent)`;

// Where the money goes, the same bar on the Flexible card and in its sheet:
// in full colour as far as it reaches, faded past the tick. With onPick,
// tapping a colour opens its row; that's a shortcut, the row is the control.
export function FlexibleBar({
  sum,
  focused = null,
  onPick,
  className,
}: {
  sum: FlexibleSum;
  focused?: FlexiblePartKey | null;
  onPick?: (part: FlexiblePartKey) => void;
  className?: string;
}) {
  const segments: { id: string; part: FlexiblePartKey | null; amount: number; color: string }[] = [
    ...sum.parts.flatMap(({ key, amount, covered }) => [
      { id: key, part: key, amount: covered, color: FLEXIBLE_PART_COLOR[key] },
      { id: `${key}-uncovered`, part: key, amount: amount - covered, color: uncovered(FLEXIBLE_PART_COLOR[key]) },
    ]),
    { id: "ready", part: null, amount: sum.ready, color: FLEXIBLE_READY_COLOR },
  ].filter((segment) => segment.amount > 0.005);
  const needed = sum.parts.reduce((total, part) => total + part.amount, 0);

  return (
    <div className="relative w-full" aria-hidden>
      <div className={cn("flex w-full gap-0.5 overflow-hidden rounded-full", className)}>
        {segments.map(({ id, part, amount, color }) => {
          const look = {
            className: cn(
              "h-full min-w-1 rounded-[3px] transition-[flex-grow,opacity] duration-500",
              focused && part !== focused && "opacity-30",
            ),
            style: { backgroundColor: color, flex: `${amount} 0 0` },
          };
          return onPick && part ? (
            <button key={id} type="button" tabIndex={-1} onClick={() => onPick(part)} {...look} />
          ) : (
            <span key={id} {...look} />
          );
        })}
      </div>
      {sum.short > 0 && (
        <span
          className="absolute -inset-y-0.5 w-0.5 rounded-full bg-foreground"
          style={{ left: `${(Math.max(0, sum.have) / needed) * 100}%` }}
        />
      )}
    </div>
  );
}
