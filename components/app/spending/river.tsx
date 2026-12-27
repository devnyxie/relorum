"use client";

import { memo } from "react";
import { formatWholePrice } from "@/lib/domain";
import type { SpendingMonth } from "@/lib/spending-history";
import { isWide } from "./panel-layout";
import { Bands, type Layer, stackHeight } from "./bands";

export const LABEL_ROOM = 26;
export const NAME_ROOM = 32;
export const stageHeight = (riverHeight: number) => LABEL_ROOM + riverHeight + NAME_ROOM;
// Twelve months fit the page on desktop.
const MIN_STEP = 76;
const BREAK = 6;

// Two months and most of a third, cut off so it's clear there are more.
const NARROW_MONTHS = 2.75;

export function stepOf(width: number, count: number): number {
  if (isWide(width)) return Math.max(MIN_STEP, width / count);
  return width / (count > 3 ? NARROW_MONTHS : count);
}

// Where a month is drawn within the river. The last one stands apart by BREAK.
export function monthBox(index: number, count: number, step: number): { x: number; width: number } {
  const left = count > 1 && index === count - 1 ? BREAK / 2 : 0;
  const right = index === count - 2 ? BREAK / 2 : 0;
  return { x: index * step + left, width: step - left - right };
}

// Where the number on top of a month sits.
export const amountTop = (layers: Layer[], month: number, height: number) => LABEL_ROOM + height - stackHeight(layers, month) - 24;

interface RiverProps {
  months: SpendingMonth[];
  layers: Layer[];
  // The number on top of each month.
  amounts: number[];
  currency: string;
  step: number;
  height: number;
}

// The running month stands apart, so it doesn't read as a drop.
// Memoized: redrawing it on every frame of a month opening drops frames on phones.
export const River = memo(function River({ months, layers, amounts, currency, step, height }: RiverProps) {
  const last = months.length - 1;
  return (
    <div className="relative" style={{ width: step * months.length }}>
      <div className="flex" style={{ paddingTop: LABEL_ROOM, gap: BREAK }}>
        {last > 0 && <Bands layers={layers} from={0} to={last} width={step * last - BREAK / 2} step={step} height={height} />}
        <Bands layers={layers} from={last} to={last + 1} width={last > 0 ? step - BREAK / 2 : step} step={step} height={height} />
      </div>
      <div style={{ height: NAME_ROOM }} />
      <ul>
        {months.map((m, i) => {
          const box = monthBox(i, months.length, step);
          return (
            <li key={m.key} className="pointer-events-none absolute inset-y-0 flex flex-col text-center text-footnote whitespace-nowrap text-muted-foreground" style={{ left: box.x, width: box.width }}>
              <span className="absolute inset-x-0 tabular-nums" style={{ top: amountTop(layers, i, height) }}>
                {formatWholePrice(amounts[i], currency)}
              </span>
              <span className="mt-auto flex h-7 items-center justify-center">{m.current ? `${m.short} so far` : m.short}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
});
