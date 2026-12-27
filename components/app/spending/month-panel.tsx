"use client";

import { X } from "lucide-react";
import { formatWholePrice } from "@/lib/domain";
import type { SpendingHistory, SpendingMonth } from "@/lib/spending-history";
import type { Layer } from "./bands";
import { type Cut, LooseMonth } from "./loose-month";
import { MonthList } from "./month-list";
import { panelLayout } from "./panel-layout";
import { amountTop, LABEL_ROOM } from "./river";
import { mix, useGlide } from "./use-glide";
import type { Merchants } from "./use-merchants";
import type { Streams } from "./use-streams";

// The list waits until the other months have left.
const LIST_FROM = 0.8;
const CROSS = 18;

// From the river's label style to the opened month's, so closing ends on exactly what the river draws.
const emphasis = (weight: number, t: number) => ({
  color: `color-mix(in oklab, var(--foreground) ${t * 100}%, var(--muted-foreground))`,
  fontWeight: mix(400, weight, t),
});

interface MonthPanelProps {
  history: SpendingHistory;
  month: SpendingMonth;
  amount: number;
  currency: string;
  // This month's bands only.
  layers: Layer[];
  cut: Cut;
  streams: Streams;
  merchants: Merchants;
  onOpenMerchant: (category: string, merchant: string | null) => void;
  // Where the month sits in the river, within the card.
  home: { x: number; width: number };
  cardWidth: number;
  // The river's.
  height: number;
  // 0 in the river, 1 fully open.
  t: number;
  closeRef: React.Ref<HTMLButtonElement>;
  closeLabel: string;
  onClose: (event: React.MouseEvent) => void;
}

export function MonthPanel({ history, month, amount, currency, layers, cut, streams, merchants, onOpenMerchant, home, cardWidth, height, t, closeRef, closeLabel, onClose }: MonthPanelProps) {
  const heights = useGlide(layers.map((l) => l.heights[0]));
  const layout = panelLayout(cardWidth, home.width);
  const { block, gap } = layout;
  const width = mix(home.width, block, t);
  const shown = layers.map((l, i) => ({ ...l, heights: [heights[i]] }));
  return (
    <>
      <button
        ref={closeRef}
        type="button"
        aria-label={closeLabel}
        onClick={onClose}
        className="group/month absolute inset-y-0 left-0 rounded-lg text-center text-footnote whitespace-nowrap"
        style={{ width, transform: `translateX(${mix(home.x, 0, t)}px)` }}
      >
        <span className="absolute inset-x-0" style={{ top: LABEL_ROOM }}>
          <LooseMonth layers={shown} cut={cut} loose={t} width={width} height={height} />
        </span>
        <span className="absolute inset-x-0 tabular-nums" style={{ ...emphasis(600, t), top: amountTop(shown, 0, height) }}>
          {formatWholePrice(amount, currency)}
        </span>
        <span className="absolute inset-x-0 bottom-0 flex justify-center">
          <span className="relative flex h-7 shrink-0 items-center px-2" style={emphasis(500, t)}>
            <span className="absolute inset-0 rounded-full bg-raised transition-colors group-hover/month:bg-foreground/15" style={{ opacity: t }} />
            <span className="relative">{month.short}</span>
            {month.current && (
              <span className="relative overflow-hidden whitespace-pre" style={layout.compact ? { maxWidth: `${(1 - t) * 3.5}em` } : undefined}>
                {" so far"}
              </span>
            )}
            {/* A phone has the one in the card's corner close by. */}
            {layout.wide && (
              <span className="relative flex justify-end overflow-hidden" style={{ width: CROSS * t, opacity: t }}>
                <X className="size-3.5 shrink-0" aria-hidden />
              </span>
            )}
          </span>
        </span>
      </button>
      <div
        // The second click of a double-click would land on a row nobody can see yet.
        inert={t < 1}
        className="absolute inset-y-0 right-0"
        style={{ left: block + gap, opacity: Math.max(0, (t - LIST_FROM) / (1 - LIST_FROM)), transform: `translateX(${(1 - t) * 48}px)` }}
      >
        <MonthList history={history} month={month} merchants={merchants} currency={currency} streams={streams} wide={layout.wide} graph={height} onOpenMerchant={onOpenMerchant} />
      </div>
    </>
  );
}
