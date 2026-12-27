"use client";

import { useRef, useState } from "react";
import { motion } from "motion/react";
import { type ItemType, TODAY, addDays, formatPrice, fromISO, monthName, monthShort, shortDate, toISO } from "@/lib/domain";
import type { Charge } from "@/lib/items-api";
import { kindColorVar, kindTint } from "@/lib/item-kinds";

// Charges within 1% of each other count as the same price: bank amounts for
// "the same" bill wobble a little with rounding or currency conversion.
const SAME_PRICE = 0.01;
const MIN_CHARGES = 2;
const DAY = 86_400_000;
const grow = { duration: 0.6, ease: [0.22, 1, 0.36, 1] } as const;

export interface ChargeHistory {
  charges: Charge[];
  currency: string;
  avgIntervalDays: number | null;
}

function summary(points: Charge[], money: (n: number) => string) {
  if (points.length === 1) {
    return (
      <>
        Bought on <span className="text-foreground">{shortDate(points[0].date)}</span> for {money(points[0].amount)}.
      </>
    );
  }
  const changes = points.filter((p, i) => i > 0 && Math.abs(p.amount - points[i - 1].amount) > SAME_PRICE * Math.max(1, points[i - 1].amount));
  if (!changes.length) {
    return (
      <>
        Same price for the last <span className="text-foreground">{points.length} charges</span>, {money(points.at(-1)!.amount)} each time.
      </>
    );
  }
  const amounts = points.map((p) => p.amount);
  if (changes.length > points.length / 3) {
    return (
      <>
        Varies between <span className="text-foreground">{money(Math.min(...amounts))}</span> and{" "}
        <span className="text-foreground">{money(Math.max(...amounts))}</span> over the last {points.length} charges.
      </>
    );
  }
  const latest = changes.at(-1)!;
  const before = points[points.indexOf(latest) - 1].amount;
  return (
    <>
      {latest.amount > before ? "Went up" : "Went down"} from {money(before)} to <span className="text-foreground">{money(latest.amount)}</span> in{" "}
      {monthName(fromISO(latest.date).getMonth())}.
    </>
  );
}

// The first day of every month inside the span, as axis labels.
function monthTicks(start: number, end: number): { at: number; label: string }[] {
  const ticks: { at: number; label: string }[] = [];
  const d = new Date(start);
  d.setDate(1);
  d.setMonth(d.getMonth() + 1);
  while (d.getTime() < end) {
    ticks.push({ at: d.getTime(), label: monthShort(d.getMonth()) });
    d.setMonth(d.getMonth() + 1);
  }
  const step = Math.ceil(ticks.length / 6);
  return ticks.filter((_, i) => i % step === 0);
}

// What the bank has charged so far, on a real calendar: each bar sits on
// its date, so gaps and rhythm show; the dashed line is the average and the
// hollow bar where the next charge should land. Pointing at the chart reads
// out the nearest charge.
// nextDate, when the form already says when it is due, keeps the two in step.
export function PriceHistory({ history, kind, nextDate }: { history: ChargeHistory; kind: ItemType; nextDate?: string }) {
  const chart = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const points = history.charges;
  const money = (n: number) => formatPrice(n, history.currency);
  if (points.length < MIN_CHARGES) return points.length ? <p className="text-footnote text-muted-foreground">{summary(points, money)}</p> : null;

  const times = points.map((p) => fromISO(p.date).getTime());
  const interval = history.avgIntervalDays ?? (times.at(-1)! - times[0]) / DAY / (points.length - 1);
  const next = nextDate ? fromISO(nextDate) : addDays(fromISO(points.at(-1)!.date), Math.max(1, Math.round(interval)));
  const start = times[0];
  const end = Math.max(TODAY.getTime(), next.getTime()) + DAY;
  // Inset so the first and last bars aren't cut in half at the edges.
  const x = (t: number) => 1 + ((t - start) / (end - start)) * 98;

  const amounts = points.map((p) => p.amount);
  const max = Math.max(...amounts);
  const avg = amounts.reduce((a, b) => a + b, 0) / amounts.length;
  const height = (amount: number) => `${Math.max(6, (amount / max) * 100)}%`;

  const nearest = (clientX: number) => {
    const rect = chart.current!.getBoundingClientRect();
    const t = start + ((clientX - rect.left) / rect.width) * (end - start);
    let best = 0;
    times.forEach((time, i) => Math.abs(time - t) < Math.abs(times[best] - t) && (best = i));
    return best;
  };

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={chart}
        className="relative h-20 touch-none select-none"
        onPointerMove={(e) => setActive(nearest(e.clientX))}
        onPointerDown={(e) => setActive(nearest(e.clientX))}
        onPointerLeave={() => setActive(null)}
        aria-hidden
      >
        <div className="absolute inset-x-0 top-0 bottom-5">
          <div className="absolute inset-x-0 bottom-0 h-px bg-border-strong" />
          <div className="absolute inset-x-0 border-t border-dashed border-border-strong" style={{ bottom: height(avg) }}>
            <span className="absolute right-0 bottom-0.5 text-caption2 tabular-nums text-faint">avg {money(avg)}</span>
          </div>
          {points.map((p, i) => (
            <motion.span
              key={`${p.date}-${i}`}
              className="absolute bottom-0 w-1.5 origin-bottom -translate-x-1/2 rounded-t-sm"
              style={{
                left: `${x(times[i])}%`,
                height: height(p.amount),
                backgroundColor: active === i || (active === null && i === points.length - 1) ? kindColorVar(kind) : kindTint(kind, 50),
              }}
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ ...grow, delay: Math.min(i, 20) * 0.015 }}
            />
          ))}
          <span
            className="absolute bottom-0 w-1.5 -translate-x-1/2 rounded-t-sm border border-dashed"
            style={{ left: `${x(next.getTime())}%`, height: height(points.at(-1)!.amount), borderColor: kindColorVar(kind) }}
          />
        </div>
        {monthTicks(start, end).map((tick) => (
          <span key={tick.at} className="absolute bottom-0 -translate-x-1/2 text-caption2 text-faint" style={{ left: `${x(tick.at)}%` }}>
            {tick.label}
          </span>
        ))}
      </div>
      <p className="min-h-5 text-footnote text-muted-foreground" aria-live="polite">
        {active !== null ? (
          <>
            <span className="text-foreground tabular-nums">{money(points[active].amount)}</span> on {shortDate(points[active].date)}
          </>
        ) : (
          <>
            {summary(points, money)} Next expected around <span className="text-foreground">{shortDate(toISO(next))}</span>.
          </>
        )}
      </p>
    </div>
  );
}
