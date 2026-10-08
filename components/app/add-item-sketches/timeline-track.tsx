"use client";

import { useRef, useState } from "react";
import { motion } from "motion/react";
import { type ItemType, TODAY, addDays, diffDays, fromISO, monthShort, shortDate, toISO } from "@/lib/domain";
import { CADENCE_PRESETS, formatInterval } from "@/lib/interval";
import { cn } from "@/lib/utils";
import { KIND_COPY, occurrences, type SketchDraft } from "./sketch-domain";
import { kindTint } from "./sketch-fields";

// Offsets are days from today. Stock items need room behind today for "last bought".
export interface TrackDomain {
  start: number;
  span: number;
}

const CLASSIC_DOMAIN: Record<"cadence" | "range", TrackDomain> = {
  cadence: { start: 0, span: 365 },
  range: { start: -90, span: 455 },
};

// Each kind reads its own time scale: weeks for what runs out, years for what wears out.
// History (bank charges) needs room behind today.
export function kindDomain(kind: ItemType, withHistory: boolean): TrackDomain {
  switch (kind) {
    case "consumable":
      return withHistory ? { start: -90, span: 210 } : { start: -60, span: 180 };
    case "durable":
      return { start: -365, span: 1460 };
    default:
      return withHistory ? { start: -180, span: 545 } : { start: 0, span: 365 };
  }
}

const DETENT_DAYS = 3;
const RAIL_Y = 140;
const LEVELS = [28, 68, 108];

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function snapToCadence(days: number): number {
  const near = CADENCE_PRESETS.find((p) => Math.abs(p.days - days) <= DETENT_DAYS);
  return near ? near.days : days;
}

// Fortnights on a short scale, months on a year scale, half-years beyond that.
function ticksFor(domain: TrackDomain): { offset: number; label: string }[] {
  // Keeps clear of both edges so the first and last labels aren't clipped.
  const begin = domain.start + domain.span * 0.04;
  const end = domain.start + domain.span * 0.96;
  if (domain.span <= 220) {
    const first = Math.ceil(domain.start / 14) * 14;
    return Array.from({ length: Math.ceil((end - first) / 14) }, (_, i) => first + i * 14)
      .filter((offset) => offset > begin && offset < end)
      .map((offset) => ({ offset, label: shortDate(toISO(addDays(TODAY, offset))) }));
  }
  const halfYears = domain.span > 700;
  const firstMonth = TODAY.getMonth() + Math.floor(domain.start / 30) - 1;
  return Array.from({ length: Math.ceil(domain.span / 28) + 3 }, (_, i) => new Date(TODAY.getFullYear(), firstMonth + i, 1))
    .filter((first) => !halfYears || first.getMonth() % 6 === 0)
    .map((first) => ({
      offset: diffDays(first, TODAY),
      label: halfYears ? `${monthShort(first.getMonth())} ${String(first.getFullYear()).slice(2)}` : monthShort(first.getMonth()),
    }))
    .filter(({ offset }) => offset > begin && offset < end);
}

interface HandleProps {
  offset: number;
  domain: TrackDomain;
  level: number;
  min: number;
  max: number;
  label: string;
  color: string;
  locked: boolean;
  trackRef: React.RefObject<HTMLDivElement | null>;
  onChange: (offset: number) => void;
}

function Handle({ offset, domain, level, min, max, label, color, locked, trackRef, onChange }: HandleProps) {
  const [dragging, setDragging] = useState(false);
  const grab = useRef(0);
  const percent = clamp(((offset - domain.start) / domain.span) * 100, 0, 100);

  const offsetAt = (clientX: number) => {
    const rect = trackRef.current!.getBoundingClientRect();
    return domain.start + ((clientX - grab.current - rect.left) / rect.width) * domain.span;
  };

  return (
    <div className="absolute top-0 h-full w-0" style={{ left: `${percent}%` }}>
      <span className="absolute w-px -translate-x-1/2 bg-border-strong" style={{ top: level, height: RAIL_Y - level }} />
      <button
        type="button"
        role="slider"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Math.round(offset)}
        aria-disabled={locked}
        disabled={locked}
        data-base-ui-swipe-ignore
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const rect = trackRef.current!.getBoundingClientRect();
          grab.current = e.clientX - (rect.left + (percent / 100) * rect.width);
          setDragging(true);
        }}
        onPointerMove={(e) => dragging && onChange(clamp(Math.round(offsetAt(e.clientX)), min, max))}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 7 : 1;
          if (e.key === "ArrowRight") onChange(clamp(offset + step, min, max));
          if (e.key === "ArrowLeft") onChange(clamp(offset - step, min, max));
        }}
        className={cn(
          "absolute flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center outline-none",
          locked ? "cursor-default" : "cursor-grab touch-none active:cursor-grabbing",
        )}
        style={{ top: level }}
      >
        <span
          className={cn(
            "size-5 rounded-full border-2 bg-popover shadow-(--shadow-elevated) transition-[transform,border-color] duration-150 ease-out",
            dragging && "scale-125",
            locked && "border-dashed",
          )}
          style={{ borderColor: locked ? "var(--border-strong)" : color }}
        />
      </button>
      <span
        className={cn(
          "pointer-events-none absolute -translate-y-1/2 whitespace-nowrap text-footnote tabular-nums",
          locked ? "text-muted-foreground" : "text-foreground",
          percent > 72 ? "right-4" : "left-4",
        )}
        style={{ top: level }}
      >
        {label}
      </span>
    </div>
  );
}

interface TimelineTrackProps {
  draft: SketchDraft;
  onChange: (patch: Partial<SketchDraft>) => void;
  domain?: TrackDomain;
  // Past bank charges as day offsets from today, drawn as dots on the rail.
  history?: number[];
  // Derived from the bank, so the handles show the dates but can't move them.
  locked?: boolean;
}

export function TimelineTrack({ draft, onChange, domain: domainOverride, history = [], locked = false }: TimelineTrackProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const lastDetent = useRef<number | null>(null);
  const isRange = KIND_COPY[draft.kind].shape === "range";
  const domain = domainOverride ?? CLASSIC_DOMAIN[KIND_COPY[draft.kind].shape];
  const end = domain.start + domain.span;
  const color = `var(--type-${draft.kind})`;
  const anchor = diffDays(fromISO(draft.date), TODAY);
  const at = (offset: number) => ((offset - domain.start) / domain.span) * 100;
  const dateFor = (offset: number) => shortDate(toISO(addDays(TODAY, offset)));
  const anchorMin = isRange ? domain.start : Math.max(0, domain.start);

  const moveAnchor = (offset: number) => onChange({ date: toISO(addDays(TODAY, offset)) });

  const moveInterval = (offset: number) => {
    const days = snapToCadence(clamp(offset - anchor, 1, end - anchor));
    const detent = CADENCE_PRESETS.some((p) => p.days === days) ? days : null;
    if (detent && detent !== lastDetent.current) navigator.vibrate?.(8);
    lastDetent.current = detent;
    onChange({ intervalDays: days });
  };

  return (
    <div ref={trackRef} data-base-ui-swipe-ignore className="relative h-48 w-full shrink-0 select-none">
      {occurrences(draft, end).map(({ date, spanDays }) => {
        const offset = diffDays(date, TODAY);
        return (
          <span
            key={date.getTime()}
            className="absolute rounded-sm transition-[left,width] duration-200 ease-out"
            style={{
              left: `${at(offset)}%`,
              width: spanDays ? `${(spanDays / domain.span) * 100}%` : "3px",
              top: RAIL_Y - 22,
              height: 20,
              backgroundColor: kindTint(draft.kind, spanDays ? 22 : 70),
            }}
          />
        );
      })}

      <div className="absolute inset-x-0 h-px bg-border-strong" style={{ top: RAIL_Y }} />

      {history
        .filter((offset) => offset >= domain.start && offset < 0)
        .map((offset, i) => (
          <motion.span
            key={offset}
            initial={{ opacity: 0, scale: 0 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: "spring", bounce: 0, duration: 0.3, delay: Math.min(i, 20) * 0.02 }}
            className="absolute size-1.5 -translate-x-1/2 rounded-full"
            style={{ left: `${at(offset)}%`, top: RAIL_Y - 3, backgroundColor: color }}
          />
        ))}

      {ticksFor(domain).map(({ offset, label }) => (
        <span key={offset} className="absolute -translate-x-1/2 whitespace-nowrap text-caption2 text-faint" style={{ left: `${at(offset)}%`, top: RAIL_Y + 8 }}>
          {label}
        </span>
      ))}
      <span className={cn("absolute text-caption2 font-medium text-muted-foreground", at(0) > 4 && "-translate-x-1/2")} style={{ left: `${at(0)}%`, top: RAIL_Y + 24 }}>
        Today
      </span>

      <Handle
        offset={anchor}
        domain={domain}
        level={LEVELS[0]}
        min={anchorMin}
        max={isRange ? 0 : end - 1}
        label={`${KIND_COPY[draft.kind].dateLabel} ${dateFor(anchor)}`}
        color={color}
        locked={locked}
        trackRef={trackRef}
        onChange={moveAnchor}
      />

      {isRange ? (
        <>
          <Handle
            offset={anchor + draft.rangeMin}
            domain={domain}
            level={LEVELS[1]}
            min={anchor + 1}
            max={anchor + draft.rangeMax - 1}
            label={`Soonest ${draft.rangeMin} days`}
            color={color}
            locked={locked}
            trackRef={trackRef}
            onChange={(offset) => onChange({ rangeMin: offset - anchor })}
          />
          <Handle
            offset={anchor + draft.rangeMax}
            domain={domain}
            level={LEVELS[2]}
            min={anchor + draft.rangeMin + 1}
            max={end}
            label={`Latest ${draft.rangeMax} days`}
            color={color}
            locked={locked}
            trackRef={trackRef}
            onChange={(offset) => onChange({ rangeMax: offset - anchor })}
          />
        </>
      ) : (
        <Handle
          offset={anchor + draft.intervalDays}
          domain={domain}
          level={LEVELS[1]}
          min={anchor + 1}
          max={end}
          label={formatInterval(draft.intervalDays)}
          color={color}
          locked={locked}
          trackRef={trackRef}
          onChange={moveInterval}
        />
      )}
    </div>
  );
}
