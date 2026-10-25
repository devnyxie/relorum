"use client";

import { useRef } from "react";
import { motion } from "motion/react";
import { type Item, TODAY, addDays, fromISO, monthShort, shortDate, toISO } from "@/lib/domain";
import { KIND_COPY, type ItemDraft, kindColorVar, kindTint } from "@/lib/item-kinds";
import { cn } from "@/lib/utils";
import { ItemIcon } from "../item-icon";

const DAYS = 31;
const NEAR_DAYS = 3;
const at = (day: number) => `${((day - 1) / (DAYS - 1)) * 100}%`;
const glide = { type: "spring", bounce: 0, duration: 0.35 } as const;

interface Bill {
  item: Item;
  day: number;
}

// The bills already tracked that come round on a day of the month.
function monthlyBills(items: Item[]): Bill[] {
  return items
    .filter((i): i is Item & { predictedNext: string } =>
      i.showInPlanning && i.predictedNext !== null && KIND_COPY[i.type].shape === "cadence",
    )
    .map((item) => ({ item, day: fromISO(item.predictedNext).getDate() }));
}

function names(bills: Bill[]): string {
  const list = bills.map((b) => b.item.name);
  if (list.length > 3) return `${list.slice(0, 2).join(", ")} and ${list.length - 2} more`;
  return list.length <= 1 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

// The next date falling on this day of the month, from today on.
function nextDateOnDay(day: number): string {
  const inMonth = (offset: number) => {
    const last = new Date(TODAY.getFullYear(), TODAY.getMonth() + offset + 1, 0).getDate();
    return new Date(TODAY.getFullYear(), TODAY.getMonth() + offset, Math.min(day, last));
  };
  const thisMonth = inMonth(0);
  return toISO(thisMonth >= new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate()) ? thisMonth : inMonth(1));
}

function BillMarks({ bills, highlight }: { bills: Bill[]; highlight: (bill: Bill) => boolean }) {
  const perDay = new Map<number, number>();
  return (
    <>
      {bills.map((bill) => {
        const stacked = perDay.get(bill.day) ?? 0;
        perDay.set(bill.day, stacked + 1);
        return (
          <span
            key={bill.item.id}
            title={`${bill.item.name}, on the ${bill.day}.`}
            className={cn("absolute top-1 -translate-x-1/2 rounded-md ring-2 ring-surface transition-opacity", !highlight(bill) && "opacity-35")}
            style={{ left: `calc(${at(bill.day)} + ${stacked * 7}px)` }}
          >
            <ItemIcon item={bill.item} size="xs" />
          </span>
        );
      })}
    </>
  );
}

function DayTicks({ month, last }: { month: number; last: number }) {
  return (
    <>
      <div className="absolute inset-x-0 top-9 h-px bg-border-strong" />
      <span className="absolute top-12 left-0 text-caption2 whitespace-nowrap text-faint">{monthShort(month)} 1</span>
      <span className="absolute top-12 -translate-x-1/2 text-caption2 text-faint" style={{ left: at(15) }}>
        15
      </span>
      <span className="absolute top-12 -translate-x-full text-caption2 text-faint" style={{ left: at(last) }}>
        {last}
      </span>
    </>
  );
}

// Where a new item lands in the month, next to the bills already tracked.
// For repeating kinds the mark is the date itself: drag or tap anywhere on
// the month to move it, arrow keys step it. Kinds that run out show their
// restock window instead, read-only.
export function MonthStrip({ draft, items, onChange }: { draft: ItemDraft; items: Item[]; onChange: (patch: Partial<ItemDraft>) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const bills = monthlyBills(items);

  if (KIND_COPY[draft.kind].shape === "range") {
    const from = addDays(fromISO(draft.date), draft.rangeMin);
    const to = addDays(fromISO(draft.date), draft.rangeMax);
    const last = new Date(from.getFullYear(), from.getMonth() + 1, 0).getDate();
    const endDay = to.getMonth() === from.getMonth() ? to.getDate() : last;
    const inWindow = bills.filter((b) => b.day >= from.getDate() && b.day <= endDay);
    return (
      <div className="flex flex-col gap-2">
        <div className="relative h-16">
          <BillMarks bills={bills} highlight={(b) => inWindow.includes(b)} />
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
          {inWindow.length ? `, the same stretch as ${names(inWindow)}.` : ", a quiet stretch with no bills due."}
        </p>
      </div>
    );
  }

  const date = fromISO(draft.date);
  const day = date.getDate();
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const near = bills.filter((b) => Math.abs(b.day - day) <= NEAR_DAYS);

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
        <BillMarks bills={bills} highlight={(b) => near.includes(b)} />
        <motion.span
          className="absolute top-8 h-2 rounded-full"
          initial={false}
          animate={{
            left: at(Math.max(1, day - NEAR_DAYS)),
            width: `calc(${at(Math.min(DAYS, day + NEAR_DAYS))} - ${at(Math.max(1, day - NEAR_DAYS))})`,
          }}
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
          style={{ backgroundColor: kindColorVar(draft.kind), boxShadow: `0 0 0 4px ${kindTint(draft.kind, 25)}` }}
        />
        <DayTicks month={date.getMonth()} last={last} />
      </div>
      <p className="text-footnote text-muted-foreground">
        {near.length ? (
          <>
            Lands the same week as <span className="text-foreground">{names(near)}</span>. Drag it to spread your bills out.
          </>
        ) : bills.length ? (
          <>A quiet week, nothing else due within {NEAR_DAYS} days.</>
        ) : (
          <>Drag to pick its day of the month.</>
        )}
      </p>
    </div>
  );
}
