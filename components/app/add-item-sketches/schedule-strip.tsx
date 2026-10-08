"use client";

import { motion } from "motion/react";
import { TODAY, diffDays, monthShort } from "@/lib/domain";
import { occurrences, type SketchDraft } from "./sketch-domain";
import { kindTint } from "./sketch-fields";
import { type TrackDomain } from "./timeline-track";

const RAIL = 52;

// Months on most scales, half-years on a long one; kept off the edges so labels aren't clipped.
function monthTicks(domain: TrackDomain): { offset: number; label: string }[] {
  const begin = domain.start + domain.span * 0.04;
  const end = domain.start + domain.span * 0.96;
  const firstMonth = TODAY.getMonth() + Math.floor(domain.start / 30) - 1;
  return Array.from({ length: Math.ceil(domain.span / 28) + 3 }, (_, i) => new Date(TODAY.getFullYear(), firstMonth + i, 1))
    .filter((first) => domain.span <= 700 || first.getMonth() % 6 === 0)
    .map((first) => ({ offset: diffDays(first, TODAY), label: monthShort(first.getMonth()) }))
    .filter(({ offset }) => offset > begin && offset < end);
}

// Read-only picture of an item's schedule: past charges (when the bank has them) behind
// today, the next dates ahead. The marks glide when the schedule changes, so tapping a
// value in the readout shows what it means for the year.
export function ScheduleStrip({ draft, history, domain }: { draft: SketchDraft; history: number[]; domain: TrackDomain }) {
  const color = `var(--type-${draft.kind})`;
  const at = (offset: number) => ((offset - domain.start) / domain.span) * 100;

  return (
    <motion.div
      role="img"
      aria-label="Past charges and upcoming dates"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
      className="relative h-24 w-full shrink-0"
    >
      {occurrences(draft, domain.start + domain.span).map(({ date, spanDays }, i) => (
        <motion.span
          key={i}
          className="absolute rounded-sm"
          initial={false}
          animate={{
            left: `${at(diffDays(date, TODAY))}%`,
            width: spanDays ? `${(spanDays / domain.span) * 100}%` : "3px",
            backgroundColor: kindTint(draft.kind, spanDays ? 22 : 70),
          }}
          transition={{ type: "spring", bounce: 0, duration: 0.45 }}
          style={{ top: RAIL - 18, height: 16 }}
        />
      ))}

      <div className="absolute inset-x-0 h-px bg-border-strong" style={{ top: RAIL }} />

      {history
        .filter((offset) => offset >= domain.start && offset < 0)
        .map((offset, i) => (
          <motion.span
            key={offset}
            initial={{ opacity: 0, scale: 0 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: "spring", bounce: 0, duration: 0.3, delay: Math.min(i, 20) * 0.02 }}
            className="absolute size-1.5 -translate-x-1/2 rounded-full"
            style={{ left: `${at(offset)}%`, top: RAIL - 3, backgroundColor: color }}
          />
        ))}

      <span className="absolute w-px bg-foreground/40" style={{ left: `${at(0)}%`, top: RAIL - 14, height: 18 }} />

      {monthTicks(domain).map(({ offset, label }) => (
        <span key={offset} className="absolute -translate-x-1/2 text-caption2 whitespace-nowrap text-faint" style={{ left: `${at(offset)}%`, top: RAIL + 8 }}>
          {label}
        </span>
      ))}
      <span className="absolute -translate-x-1/2 text-caption2 font-medium text-muted-foreground" style={{ left: `${at(0)}%`, top: RAIL + 24 }}>
        Today
      </span>
    </motion.div>
  );
}
