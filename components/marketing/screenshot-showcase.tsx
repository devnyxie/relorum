"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  motion,
  useReducedMotion,
  useInView,
  AnimatePresence,
} from "motion/react";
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
  const frameRef = useRef<HTMLDivElement>(null);
  const isInView = useInView(frameRef, { amount: 0.4 });
  const [hovering, setHovering] = useState(false);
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
  const isPlaying =
    mounted &&
    views.length > 1 &&
    !prefersReducedMotion &&
    isInView &&
    !hovering;

  // Chained timeout state machine: dwell on the current view, move the
  // cursor to the next view's nav item, click, crossfade, repeat. Every
  // timer is tracked and cleared on cleanup so pausing (out of view,
  // hovered, reduced-motion) or unmounting never leaves a stale update
  // scheduled.
  useEffect(() => {
    if (!isPlaying) return;
    const timers: ReturnType<typeof setTimeout>[] = [];

    timers.push(
      setTimeout(() => {
        setPhase("moving");
        timers.push(
          setTimeout(() => {
            setPhase("clicking");
            timers.push(
              setTimeout(() => {
                setIndex(nextIndex);
                setPhase("dwell");
              }, CLICK_MS),
            );
          }, MOVE_MS),
        );
      }, DWELL_MS),
    );

    return () => timers.forEach(clearTimeout);
  }, [isPlaying, index, nextIndex]);

  const current = views[index];
  const target = phase === "dwell" ? current.cursor : views[nextIndex].cursor;
  const showCursor = mounted && views.length > 1 && !prefersReducedMotion;

  return (
    <motion.div
      ref={frameRef}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.55, ease: [0.16, 1, 0.3, 1] }}
      className={cn("relative", className)}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
    >
      {/* Ambient glow behind the frame — scaled down on mobile so the fixed
          blur radius doesn't read as a hard ring around a narrow frame */}
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/20 blur-[50px] sm:h-80 sm:w-80 sm:blur-[80px] lg:h-[42rem] lg:w-[42rem] lg:blur-[110px]" />

      <div className="relative z-10 rounded-[28px] border border-border bg-raised p-3 shadow-[var(--shadow-elevated)] sm:p-4">
        <div
          className="relative overflow-hidden rounded-xl"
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
              transition={{ duration: MOVE_MS / 1000, ease: [0.65, 0, 0.35, 1] }}
            >
              <motion.div
                animate={{ scale: phase === "clicking" ? 0.85 : 1 }}
                transition={{ duration: 0.15 }}
                className="drop-shadow-[0_2px_6px_rgba(0,0,0,0.5)]"
              >
                <MousePointer2 className="size-5 fill-white text-white" />
              </motion.div>

              <AnimatePresence>
                {phase === "clicking" && (
                  <motion.span
                    initial={{ scale: 0.4, opacity: 0.7 }}
                    animate={{ scale: 2.2, opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: CLICK_MS / 1000, ease: "easeOut" }}
                    className="absolute left-1.5 top-1.5 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white"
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
