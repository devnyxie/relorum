"use client";

import dynamic from "next/dynamic";
import { motion, useReducedMotion } from "motion/react";
import { HERO_BADGE, HERO_HEADLINE, HERO_SUBCOPY } from "./hero-copy";
import { WaitlistForm } from "./waitlist-form";
import { OverviewMockup } from "./overview-mockup";
import { MarketingNav } from "./marketing-nav";

// ssr:false + next/dynamic means the three.js/@react-three/fiber chunk only
// downloads once a visitor actually lands on this variant — the starfield
// and grid variants never pay for it.
const ShaderGradientBg = dynamic(
  () => import("./shader-gradient-bg").then((m) => m.ShaderGradientBg),
  { ssr: false, loading: () => null },
);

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

export function HeroGradient() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      {/* Ambient background — the shader mesh sits underneath, blurred and
          dimmed into a soft wash (not a crisp demo-widget render), with a
          dark vignette so text stays legible over any part of the gradient.
          Reduced-motion visitors get a static frame instead of the animated
          canvas, not nothing — motion is the only thing that changes. */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden bg-background">
        <div
          className="absolute -inset-x-1/4 -inset-y-1/4"
          style={{ filter: "blur(70px) saturate(1.15)", opacity: 0.55 }}
        >
          <ShaderGradientBg animate={!prefersReducedMotion} />
        </div>
        <div className="absolute inset-0 bg-radial from-transparent via-background/40 to-background" />
        <div className="absolute inset-0 bg-linear-to-b from-transparent via-transparent to-background" />
      </div>

      <MarketingNav />

      <section className="relative flex flex-1 flex-col justify-center gap-16 py-16 lg:py-24">
        <div className="mx-auto w-full max-w-5xl px-6 text-center">
          <div className="mx-auto max-w-4xl">
            <FadeUp delay={0.05} className="flex justify-center">
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/70 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur">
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
              className="relative w-full rounded-2xl border border-white/10 bg-raised/90 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.6)] backdrop-blur"
            >
              <div className="relative overflow-hidden rounded-2xl bg-background/95">
                <OverviewMockup />
              </div>
            </motion.div>
          </div>
        </div>
      </section>
    </div>
  );
}
