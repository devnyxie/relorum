"use client";

import { motion, useReducedMotion } from "motion/react";
import { HERO_BADGE, HERO_HEADLINE, HERO_SUBCOPY } from "./hero-copy";
import { WaitlistForm } from "./waitlist-form";
import { OverviewMockup } from "./overview-mockup";
import { MarketingNav } from "./marketing-nav";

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

export function HeroGridBento() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      {/* A fine, regular dot-grid — deliberately a different texture from
          the starfield's irregular scatter — plus a soft top-down vignette
          so the grid fades rather than cutting off hard. */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden bg-background">
        <div
          className="absolute inset-0 opacity-[0.09]"
          style={{
            backgroundImage:
              "radial-gradient(rgba(255,255,255,0.9) 1px, transparent 1px)",
            backgroundSize: "26px 26px",
          }}
        />
        <div className="absolute inset-0 bg-radial from-transparent via-transparent to-background" />
      </div>

      <MarketingNav />

      <section className="relative flex flex-1 items-center py-16 lg:py-20">
        <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-14 px-6 lg:grid-cols-[1fr_1fr] lg:gap-8">
          <div className="mx-auto max-w-xl text-left lg:mx-0">
            <FadeUp delay={0.05}>
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
                <span className="relative flex size-1.5">
                  <span className="absolute inline-flex size-full motion-safe:animate-ping rounded-full bg-primary opacity-75" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-primary" />
                </span>
                {HERO_BADGE}
              </span>
            </FadeUp>

            <FadeUp delay={0.15} className="mt-8">
              <h1 className="font-heading text-balance text-5xl font-bold tracking-tighter sm:text-6xl lg:text-7xl">
                {HERO_HEADLINE[0]}
                <br />
                {HERO_HEADLINE[1]}
              </h1>
            </FadeUp>

            <FadeUp delay={0.28} className="mt-6">
              <p className="max-w-md text-balance text-lg text-muted-foreground">
                {HERO_SUBCOPY}
              </p>
            </FadeUp>

            <FadeUp delay={0.4} className="mt-10 flex justify-start">
              <WaitlistForm />
            </FadeUp>
          </div>

          <motion.div
            initial={{ opacity: 0, x: 24, rotate: prefersReducedMotion ? 0 : 4 }}
            animate={{ opacity: 1, x: 0, rotate: prefersReducedMotion ? 0 : 3 }}
            transition={{ duration: 0.7, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
            whileHover={{ rotate: 0, x: 0 }}
            className="relative mx-auto w-full max-w-md lg:mx-0 lg:-mr-24 lg:max-w-none lg:translate-x-10"
          >
            <div className="overflow-hidden rounded-2xl border border-border bg-raised shadow-[0_50px_100px_-20px_rgba(0,0,0,0.65)]">
              <div className="flex items-center gap-1.5 border-b border-border px-3.5 py-2.5">
                <span className="size-2 rounded-full bg-border-strong" />
                <span className="size-2 rounded-full bg-border-strong" />
                <span className="size-2 rounded-full bg-border-strong" />
                <span className="ml-2 font-mono text-caption2 tracking-widest text-faint uppercase">
                  relorum.app
                </span>
              </div>
              <div className="overflow-hidden bg-background">
                <OverviewMockup compact />
              </div>
            </div>
          </motion.div>
        </div>
      </section>
    </div>
  );
}
