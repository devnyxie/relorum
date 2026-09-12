"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { HERO_BADGE, HERO_HEADLINE, HERO_SUBCOPY } from "./hero-copy";
import { WaitlistForm } from "./waitlist-form";
import { OverviewMockup } from "./overview-mockup";
import { MarketingNav } from "./marketing-nav";

// Hand-placed, not generated — a real starfield reads as irregular, and a
// seeded-random loop tends to clump or look uniform at this small a count.
const STAR_POSITIONS = [
  { x: 6, y: 15, size: 1.5, alpha: 0.5 },
  { x: 14, y: 42, size: 1, alpha: 0.35 },
  { x: 22, y: 8, size: 1.5, alpha: 0.4 },
  { x: 29, y: 65, size: 1, alpha: 0.3 },
  { x: 35, y: 25, size: 1.5, alpha: 0.45 },
  { x: 41, y: 52, size: 1, alpha: 0.3 },
  { x: 47, y: 12, size: 1, alpha: 0.35 },
  { x: 53, y: 38, size: 1.5, alpha: 0.4 },
  { x: 58, y: 70, size: 1, alpha: 0.3 },
  { x: 64, y: 18, size: 1.5, alpha: 0.5 },
  { x: 69, y: 48, size: 1, alpha: 0.35 },
  { x: 74, y: 6, size: 1, alpha: 0.3 },
  { x: 79, y: 58, size: 1.5, alpha: 0.4 },
  { x: 83, y: 30, size: 1, alpha: 0.35 },
  { x: 88, y: 64, size: 1.5, alpha: 0.45 },
  { x: 92, y: 14, size: 1, alpha: 0.3 },
  { x: 95, y: 44, size: 1.5, alpha: 0.4 },
  { x: 18, y: 78, size: 1, alpha: 0.25 },
  { x: 62, y: 82, size: 1, alpha: 0.25 },
  { x: 37, y: 88, size: 1, alpha: 0.25 },
];

const TWINKLE_STARS = [
  { x: 24, y: 22, size: 2, duration: 3.5, delay: 0 },
  { x: 71, y: 34, size: 2, duration: 4.2, delay: 0.8 },
  { x: 50, y: 60, size: 1.5, duration: 3.8, delay: 1.6 },
];

function FadeUp({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function HeroStarfield() {
  const prefersReducedMotion = useReducedMotion();
  // useReducedMotion() returns null during SSR (no matchMedia on the
  // server), so gating which elements render on it directly - not just
  // their animate prop - renders different DOM server vs. client on a
  // reduced-motion visitor's first paint. Mount-gating gives both the same
  // "nothing yet" first render; the twinkle stars mounting in right after
  // is a normal client-only update, not a hydration mismatch.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      {/* ambient background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          className="absolute -top-40 left-1/2 h-144 w-144 -translate-x-1/2 rounded-full bg-primary/10 blur-[120px]"
          animate={
            prefersReducedMotion
              ? undefined
              : { x: [0, 40, -30, 0], y: [0, -20, 30, 0] }
          }
          transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
        />
        {/* Scattered stars, not a technical grid — a night-sky texture reads
            calmer behind a centered hero than repeating lines do. Positions
            are hand-placed (not tiled) so it never looks like a regular
            pattern. */}
        <div
          className="absolute inset-x-0 top-0 h-192 opacity-70"
          style={{
            backgroundImage: STAR_POSITIONS.map(
              ({ x, y, size, alpha }) =>
                `radial-gradient(${size}px ${size}px at ${x}% ${y}%, rgba(255,255,255,${alpha}), transparent 60%)`,
            ).join(", "),
          }}
        />
        {mounted &&
          !prefersReducedMotion &&
          TWINKLE_STARS.map((star, i) => (
            <motion.span
              key={i}
              className="absolute rounded-full bg-foreground"
              style={{
                left: `${star.x}%`,
                top: `${star.y}%`,
                width: star.size,
                height: star.size,
              }}
              animate={{ opacity: [0.2, 0.9, 0.2] }}
              transition={{
                duration: star.duration,
                repeat: Infinity,
                ease: "easeInOut",
                delay: star.delay,
              }}
            />
          ))}
        <div className="absolute inset-0 bg-linear-to-b from-transparent via-transparent to-background" />
      </div>

      <MarketingNav />

      <section className="relative flex flex-1 flex-col justify-center gap-16 py-16 lg:py-24">
        <div className="mx-auto w-full max-w-5xl px-6 text-center">
          <div className="mx-auto max-w-4xl">
            <FadeUp delay={0.05} className="flex justify-center">
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
                <span className="relative flex size-1.5">
                  <span className="absolute inline-flex size-full motion-safe:animate-ping rounded-full bg-primary opacity-75" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-primary" />
                </span>
                {HERO_BADGE}
              </span>
            </FadeUp>

            <FadeUp delay={0.15} className="mt-8">
              <h1 className="font-heading text-balance text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">
                {HERO_HEADLINE[0]}
                <br />
                {HERO_HEADLINE[1]}
              </h1>
            </FadeUp>

            <FadeUp delay={0.28} className="mt-6">
              <p className="mx-auto max-w-xl text-balance text-lg text-muted-foreground">
                {HERO_SUBCOPY}
              </p>
            </FadeUp>

            <FadeUp delay={0.4} className="mt-10 flex justify-center">
              <WaitlistForm />
            </FadeUp>
          </div>
        </div>

        <div className="px-6">
          <div
            className="relative mx-auto w-full max-w-4xl overflow-hidden pb-12"
            style={{
              maskImage: "linear-gradient(to bottom, black 88%, transparent 100%)",
              WebkitMaskImage: "linear-gradient(to bottom, black 88%, transparent 100%)",
            }}
          >
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.55, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-full"
            >
              <div className="pointer-events-none absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/20 blur-[50px] sm:h-80 sm:w-80 sm:blur-[80px] lg:h-[42rem] lg:w-[42rem] lg:blur-[110px]" />
              <div className="relative z-10 rounded-[28px] border border-border bg-raised p-3 shadow-[var(--shadow-elevated)] sm:p-4">
                <div className="relative overflow-hidden rounded-xl bg-background">
                  <OverviewMockup />
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>
    </div>
  );
}
