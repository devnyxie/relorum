"use client";

import { useRef } from "react";
import { motion } from "motion/react";
import { addDays, fromISO, monthName, monthShort, shortDate, toISO } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { type SketchDraft, type SketchPayment, money } from "./sketch-domain";
import { kindTint } from "./sketch-fields";
import {
  MONTHLY_TOTAL,
  NEAR_DAYS,
  SKETCH_BILLS,
  billsNear,
  isRangeKind,
  monthlyCost,
  nextDateOnDay,
  priceHistory,
  type SketchBill,
} from "./sketch-context";

const DAYS = 31;
const at = (day: number) => `${((day - 1) / (DAYS - 1)) * 100}%`;
const glide = { type: "spring", bounce: 0, duration: 0.35 } as const;

function names(bills: SketchBill[]): string {
  const list = bills.map((b) => b.name);
  return list.length <= 1 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

function BillMark({ bill, dim }: { bill: SketchBill; dim: boolean }) {
  const Icon = bill.icon;
  return (
    <span
      title={`${bill.name}, ${money(bill.monthly)} on the ${bill.day}.`}
      className={cn("absolute top-1 flex size-5 -translate-x-1/2 items-center justify-center rounded-md transition-opacity", dim && "opacity-40")}
      style={{ left: at(bill.day), backgroundColor: kindTint(bill.kind, 18), color: `var(--type-${bill.kind})` }}
    >
      <Icon className="size-3" aria-hidden />
    </span>
  );
}

function DayTicks({ month, last }: { month: number; last: number }) {
  return (
    <>
      <div className="absolute inset-x-0 top-9 h-px bg-border-strong" />
      {[1, 15, last].map((day) => (
        <span key={day} className="absolute top-12 -translate-x-1/2 text-caption2 whitespace-nowrap text-faint first:translate-x-0" style={{ left: at(day) }}>
          {day === 1 ? `${monthShort(month)} 1` : day}
        </span>
      ))}
    </>
  );
}

// Where a new item lands in the month, against the bills already tracked. For repeating kinds
// the mark is the date itself: drag or tap anywhere on the month to move it, arrow keys step it.
// Kinds that run out show their restock window instead, read-only.
export function MonthStrip({ draft, onChange }: { draft: SketchDraft; onChange: (patch: Partial<SketchDraft>) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const color = `var(--type-${draft.kind})`;
  const range = isRangeKind(draft.kind);

  if (range) {
    const from = addDays(fromISO(draft.date), draft.rangeMin);
    const to = addDays(fromISO(draft.date), draft.rangeMax);
    const last = new Date(from.getFullYear(), from.getMonth() + 1, 0).getDate();
    const endDay = to.getMonth() === from.getMonth() ? to.getDate() : last;
    const inWindow = SKETCH_BILLS.filter((b) => b.day >= from.getDate() && b.day <= endDay);
    return (
      <div className="flex flex-col gap-2">
        <div className="relative h-16">
          {SKETCH_BILLS.map((bill) => (
            <BillMark key={bill.name} bill={bill} dim={!inWindow.includes(bill)} />
          ))}
          <motion.span
            className="absolute top-7 h-4 rounded-sm"
            initial={false}
            animate={{ left: at(from.getDate()), width: `calc(${at(endDay)} - ${at(from.getDate())} + 4px)` }}
            transition={glide}
            style={{ backgroundColor: kindTint(draft.kind, 30), boxShadow: `inset 0 0 0 1px ${kindTint(draft.kind, 60)}` }}
          />
          <DayTicks month={from.getMonth()} last={last} />
        </div>
        <p className="text-footnote text-muted-foreground">
          Likely needed <span className="text-foreground">{shortDate(toISO(from))} to {shortDate(toISO(to))}</span>
          {inWindow.length ? `, the same stretch as ${names(inWindow)}.` : ", a quiet stretch with nothing else due."}
        </p>
      </div>
    );
  }

  const date = fromISO(draft.date);
  const day = date.getDate();
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const near = billsNear(day);

  const setDay = (next: number) => {
    const clamped = Math.min(DAYS, Math.max(1, next));
    if (clamped !== day) onChange({ date: nextDateOnDay(clamped) });
  };
  const dayAt = (clientX: number) => {
    const rect = track.current!.getBoundingClientRect();
    return Math.round(((clientX - rect.left) / rect.width) * (DAYS - 1)) + 1;
  };

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={track}
        className="relative h-16 cursor-pointer touch-none select-none"
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDay(dayAt(e.clientX));
        }}
        onPointerMove={(e) => dragging.current && setDay(dayAt(e.clientX))}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        {SKETCH_BILLS.map((bill) => (
          <BillMark key={bill.name} bill={bill} dim={!near.includes(bill)} />
        ))}
        <motion.span
          className="absolute top-8 h-2 rounded-full"
          initial={false}
          animate={{ left: at(Math.max(1, day - NEAR_DAYS)), width: `calc(${at(Math.min(DAYS, day + NEAR_DAYS))} - ${at(Math.max(1, day - NEAR_DAYS))})` }}
          transition={glide}
          style={{ backgroundColor: kindTint(draft.kind, 14) }}
        />
        <motion.span
          role="slider"
          tabIndex={0}
          aria-label="Day of the month"
          aria-valuemin={1}
          aria-valuemax={DAYS}
          aria-valuenow={day}
          aria-valuetext={shortDate(draft.date)}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setDay(day - 1);
            if (e.key === "ArrowRight") setDay(day + 1);
          }}
          className="absolute top-7 size-4 -translate-x-1/2 cursor-grab rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
          initial={false}
          animate={{ left: at(day) }}
          transition={glide}
          style={{ backgroundColor: color, boxShadow: `0 0 0 4px ${kindTint(draft.kind, 25)}` }}
        />
        <DayTicks month={date.getMonth()} last={last} />
      </div>
      <p className="text-footnote text-muted-foreground">
        {near.length ? (
          <>
            Lands the same week as <span className="text-foreground">{names(near)}</span>. Drag it to spread your bills out.
          </>
        ) : (
          <>A quiet week, nothing else due within {NEAR_DAYS} days.</>
        )}
      </p>
    </div>
  );
}

// What the bank has charged so far. A price that never moved is a sentence, not a chart.
export function PriceHistory({ payment, kind }: { payment: SketchPayment; kind: SketchDraft["kind"] }) {
  const points = priceHistory(payment);
  const amounts = points.map((p) => p.amount);
  const min = Math.min(...amounts);
  const max = Math.max(...amounts);
  const changes = points.filter((p, i) => i > 0 && p.amount !== points[i - 1].amount);

  if (!changes.length) {
    return (
      <p className="text-footnote text-muted-foreground">
        Same price for all <span className="text-foreground">{points.length} charges</span>, {money(payment.amount)} each time.
      </p>
    );
  }

  const x = (i: number) => (i / Math.max(1, points.length - 1)) * 100;
  const y = (amount: number) => 34 - ((amount - min) / Math.max(0.01, max - min)) * 26;
  const path = points.map((p, i) => (i === 0 ? `M0 ${y(p.amount)}` : `H${x(i)} V${y(p.amount)}`)).join(" ") + " H100";
  const latest = changes.at(-1)!;
  const before = points[points.indexOf(latest) - 1].amount;
  const color = `var(--type-${kind})`;

  return (
    <div className="flex flex-col gap-2">
      <div className="relative h-16">
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
          <motion.path
            d={path}
            fill="none"
            stroke={color}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>
        {changes.map((p) => (
          <span
            key={p.date.getTime()}
            className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{ left: `${x(points.indexOf(p))}%`, top: `${(y(p.amount) / 40) * 100}%`, backgroundColor: color }}
          />
        ))}
        <span className="absolute bottom-0 left-0 text-caption2 tabular-nums text-faint">{money(points[0].amount)}</span>
        <span className="absolute right-0 bottom-0 text-caption2 tabular-nums text-muted-foreground">{money(payment.amount)}</span>
      </div>
      <p className="text-footnote text-muted-foreground">
        {latest.amount > before ? "Went up" : "Went down"} from {money(before)} to{" "}
        <span className="text-foreground">{money(latest.amount)}</span> in {monthName(latest.date.getMonth())}
        {changes.length > 1 && `, its ${changes.length === 2 ? "second" : `${changes.length}th`} change since you started paying`}.
      </p>
    </div>
  );
}

// The cost of saying yes, in the one number people already watch.
export function MonthlyImpact({ draft }: { draft: SketchDraft }) {
  const monthly = monthlyCost(draft);
  if (monthly == null || monthly <= 0) return null;
  return (
    <p className="text-footnote text-muted-foreground">
      <span className="font-medium text-foreground tabular-nums">+{money(monthly)}</span> a month. Your recurring total becomes{" "}
      <span className="font-medium text-foreground tabular-nums">{money(MONTHLY_TOTAL + monthly)}</span>.
    </p>
  );
}
