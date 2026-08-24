"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { motion, useReducedMotion, AnimatePresence } from "motion/react";
import { MousePointer2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ScreenshotView {
  id: string;
  label: string;
  image: string;
  alt: string;
  /** Position of this view's own sidebar nav item, as a % of the image itself. */
  cursor: { xPct: number; yPct: number };
}

const DWELL_MS = 1800;
const MOVE_MS = 700;
const CLICK_MS = 400;

export function ScreenshotShowcase({
  className,
  views,
}: {
  className?: string;
  views: ScreenshotView[];
}) {
  const prefersReducedMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<"dwell" | "moving" | "clicking">("dwell");
  // `useReducedMotion()` can't know the answer during SSR/the first client
  // render (no window yet), so gating the cursor's mount on it directly
  // would render different DOM on the server vs. the client's first paint —
  // a hydration mismatch. Only branch on it after mount, once both sides
  // agree.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const nextIndex = (index + 1) % views.length;
  const isPlaying = mounted && views.length > 1 && !prefersReducedMotion;

  // One timer alive at a time, driven by `phase`: each phase change is what
  // schedules the *next* one, so there's never a nested closure that can
  // capture a stale index. Advancing the index uses a functional update for
  // the same reason — it always reads the latest value, never whatever
  // `index` happened to be when this effect last ran.
  useEffect(() => {
    if (!isPlaying) return;
    const delay =
      phase === "dwell" ? DWELL_MS : phase === "moving" ? MOVE_MS : CLICK_MS;

    const timer = setTimeout(() => {
      if (phase === "dwell") {
        setPhase("moving");
      } else if (phase === "moving") {
        setPhase("clicking");
      } else {
        setIndex((i) => (i + 1) % views.length);
        setPhase("dwell");
      }
    }, delay);

    return () => clearTimeout(timer);
  }, [isPlaying, phase, views.length]);

  const current = views[index];
  const target = phase === "dwell" ? current.cursor : views[nextIndex].cursor;
  const showCursor = mounted && views.length > 1 && !prefersReducedMotion;

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.55, ease: [0.16, 1, 0.3, 1] }}
      className={cn("relative", className)}
    >
      {/* Ambient glow behind the frame — scaled down on mobile so the fixed
          blur radius doesn't read as a hard ring around a narrow frame */}
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/20 blur-[50px] sm:h-80 sm:w-80 sm:blur-[80px] lg:h-[42rem] lg:w-[42rem] lg:blur-[110px]" />

      <div className="relative z-10 rounded-[28px] border border-border bg-raised p-3 shadow-[var(--shadow-elevated)] sm:p-4">
        {/* bg-background (not the frame's lighter bg-raised) so the ~25%
            background bleed-through inherent to a two-layer opacity
            crossfade at its midpoint blends into near-black instead of
            flashing toward the card's lighter gray. */}
        <div
          className="relative overflow-hidden rounded-xl bg-background"
          style={{ aspectRatio: "1440 / 900" }}
        >
          {views.map((view, i) => (
            <Image
              key={view.id}
              src={view.image}
              alt={view.alt}
              fill
              sizes="1100px"
              priority={i === 0}
              className={cn(
                "object-contain transition-opacity duration-500 ease-out",
                i === index ? "opacity-100" : "opacity-0",
              )}
            />
          ))}

          {showCursor && (
            <motion.div
              className="pointer-events-none absolute z-20"
              animate={{ left: `${target.xPct}%`, top: `${target.yPct}%` }}
              transition={{
                duration: MOVE_MS / 1000,
                ease: [0.65, 0, 0.35, 1],
              }}
            >
              <motion.div
                animate={{ scale: phase === "clicking" ? 0.85 : 1 }}
                transition={{ duration: 0.15 }}
                className="drop-shadow-[0_2px_6px_rgba(0,0,0,0.5)]"
              >
                <MousePointer2 className="size-3.5 fill-white text-white sm:size-4 lg:size-5" />
              </motion.div>

              <AnimatePresence>
                {phase === "clicking" && (
                  <motion.span
                    initial={{ scale: 0.4, opacity: 0.7 }}
                    animate={{ scale: 2.2, opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: CLICK_MS / 1000, ease: "easeOut" }}
                    className="absolute left-1 top-1 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white sm:left-1.25 sm:top-1.25 sm:size-3.5 lg:left-1.5 lg:top-1.5 lg:size-4"
                  />
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
