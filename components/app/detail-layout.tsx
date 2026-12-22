"use client";

import { motion } from "motion/react";
import { cn } from "@/lib/utils";

// Building blocks shared by the item and wish detail sheets.

// Follows a DetailCover: the icon is cut into the wash's lower edge, the
// name and what goes with it below. Under a framed photo they sit side by side.
export function DetailIdentity({
  icon,
  name,
  meta,
  underFrame = false,
  className,
}: {
  // The icon tile, usually wrapped in its picker button.
  icon: React.ReactNode;
  name: React.ReactNode;
  // Type, tags, badges - one wrapping line under the name.
  meta?: React.ReactNode;
  underFrame?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0", underFrame ? "items-center gap-4" : "flex-col items-start gap-3", className)}>
      <div className={cn("shrink-0", !underFrame && "relative -mt-10 rounded-2xl bg-card ring-6 ring-(--detail-edge,var(--surface))")}>{icon}</div>
      <div className="flex w-full min-w-0 flex-col items-start gap-1.5">
        {name}
        {meta && <div className="flex flex-wrap items-center gap-1.5">{meta}</div>}
      </div>
    </div>
  );
}

export function DetailTypeLabel({ label, color }: { label: string; color: string }) {
  return (
    <span className="mr-1 flex items-center gap-1.5 text-footnote font-medium" style={{ color }}>
      <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
      {label}
    </span>
  );
}

export function DetailHero({
  value,
  unit,
  visual,
  caption,
}: {
  value: React.ReactNode;
  unit?: React.ReactNode;
  visual?: React.ReactNode;
  caption?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <div className="text-title1 font-semibold tabular-nums tracking-tight text-foreground">{value}</div>
        {unit && <span className="text-footnote tabular-nums text-muted-foreground">{unit}</span>}
      </div>
      {visual}
      {caption && <div className="text-footnote leading-relaxed text-muted-foreground">{caption}</div>}
    </div>
  );
}

// Grows from empty on first view and tweens on change (MotionConfig turns
// that off for reduced motion).
export function ProgressTrack({
  percent,
  color,
  className = "h-2",
}: {
  percent: number;
  color: string;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div
      className={cn("w-full overflow-hidden rounded-full bg-foreground/10", className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
    >
      <motion.div
        className="h-full rounded-full"
        style={{ backgroundColor: color }}
        initial={{ width: 0 }}
        animate={{ width: `${clamped}%` }}
        transition={{ duration: 0.7, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}

// A titled part of a detail page: a heading, an optional muted total on
// the right, then the content with no card of its own.
export function DetailSection({
  title,
  trailing,
  children,
}: {
  title: string;
  trailing?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-headline font-semibold text-foreground">{title}</h2>
        {trailing && <span className="text-footnote tabular-nums text-muted-foreground">{trailing}</span>}
      </div>
      {children}
    </section>
  );
}
