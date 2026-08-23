"use client";

import { motion, useReducedMotion } from "motion/react";
import {
  SiAirbnb,
  SiAudible,
  SiIcloud,
  SiNetflix,
  SiPlaystation,
  SiSpotify,
  SiUber,
  SiYoutube,
} from "@icons-pack/react-simple-icons";
import { ScreenshotShowcase } from "./screenshot-showcase";
import { RoadmapSection } from "./roadmap-section";
import { WaitlistForm } from "./waitlist-form";

const subscriptionLogos = [
  { Icon: SiNetflix, name: "Netflix" },
  { Icon: SiSpotify, name: "Spotify" },
  { Icon: SiYoutube, name: "YouTube" },
  { Icon: SiUber, name: "Uber" },
  { Icon: SiAirbnb, name: "Airbnb" },
  { Icon: SiIcloud, name: "iCloud" },
  { Icon: SiPlaystation, name: "PlayStation" },
  { Icon: SiAudible, name: "Audible" },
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

export function ComingSoon() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <main className="relative flex min-h-screen flex-col overflow-hidden bg-background text-foreground">
      {/* ambient background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          className="absolute -top-40 left-1/2 h-[36rem] w-[36rem] -translate-x-1/2 rounded-full bg-primary/10 blur-[120px]"
          animate={
            prefersReducedMotion
              ? undefined
              : { x: [0, 40, -30, 0], y: [0, -20, 30, 0] }
          }
          transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
        />
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              "linear-gradient(to right, var(--foreground) 1px, transparent 1px), linear-gradient(to bottom, var(--foreground) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
          }}
        />
        <div className="absolute inset-0 bg-linear-to-b from-transparent via-transparent to-background" />
      </div>

      {/* nav */}
      <div className="relative mx-auto w-full max-w-5xl px-6">
        <FadeUp className="flex items-center justify-between pt-8">
          <span className="flex items-center gap-2">
            <img src="/icon-light.svg" alt="" className="size-6" />
            <span className="text-sm font-medium tracking-tight">
              JinseiLoop
            </span>
          </span>
          <a
            href="mailto:hello@jinseiloop.com"
            className="rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
          >
            Contact
          </a>
        </FadeUp>
      </div>

      {/* hero — screenshot bleeds to the viewport edge on large screens */}
      <section className="relative flex flex-1 flex-col justify-center py-16 lg:min-h-[42rem] lg:py-0">
        <div className="mx-auto w-full max-w-5xl px-6">
          <div className="max-w-md lg:max-w-lg">
            <FadeUp delay={0.05}>
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
                <span className="relative flex size-1.5">
                  <span className="absolute inline-flex size-full motion-safe:animate-ping rounded-full bg-primary opacity-75" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-primary" />
                </span>
                Now taking early access
              </span>
            </FadeUp>

            <FadeUp delay={0.15} className="mt-8">
              <h1 className="font-heading text-balance text-4xl font-semibold tracking-tight sm:text-6xl">
                Track it once.
                <br />
                Forget it exists.
              </h1>
            </FadeUp>

            <FadeUp delay={0.28} className="mt-6">
              <p className="text-balance text-lg text-muted-foreground">
                JinseiLoop tracks your subscriptions, bills, warranties, and
                everyday refills, so you never have to think about them until
                it matters.
              </p>
            </FadeUp>

            <FadeUp delay={0.4} className="mt-10">
              <WaitlistForm />
            </FadeUp>
          </div>
        </div>

        <div className="mt-10 px-6 lg:absolute lg:inset-y-0 lg:right-0 lg:mt-0 lg:flex lg:w-[50vw] lg:items-center lg:px-0 lg:pl-8">
          <ScreenshotShowcase className="w-full" />
        </div>
      </section>

      <div className="relative mx-auto w-full max-w-5xl flex-1 flex-col px-6">
        {/* bento — real things, not abstractions */}
        <div className="py-24">
          <FadeUp className="mb-8 max-w-xl">
            <h2 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
              Everything that quietly repeats.
            </h2>
          </FadeUp>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {/* Subscriptions — hero tile, real brand logos */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-xl border p-6 sm:col-span-3"
              style={
                {
                  "--card-accent": "var(--type-subscription)",
                  borderColor: "color-mix(in oklab, var(--card-accent) 20%, var(--border))",
                  backgroundColor: "color-mix(in oklab, var(--card-accent) 10%, var(--card))",
                } as React.CSSProperties
              }
            >
              <h3 className="font-heading text-lg font-semibold">
                Every subscription, tracked.
              </h3>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">
                Netflix, Spotify, the gym, the cloud storage you forgot about.
                If it renews, JinseiLoop already knows.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                {subscriptionLogos.map(({ Icon, name }) => (
                  <span
                    key={name}
                    title={name}
                    className="flex size-12 items-center justify-center rounded-full bg-black/30"
                  >
                    <Icon
                      size={20}
                      color={name === "Uber" ? "#ffffff" : "default"}
                    />
                  </span>
                ))}
              </div>
            </motion.div>

            {/* Consumables */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.58, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-xl border p-5"
              style={
                {
                  "--card-accent": "var(--type-consumable)",
                  borderColor: "color-mix(in oklab, var(--card-accent) 20%, var(--border))",
                  backgroundColor: "color-mix(in oklab, var(--card-accent) 8%, var(--card))",
                } as React.CSSProperties
              }
            >
              <span
                className="text-xs font-medium"
                style={{ color: "var(--type-consumable)" }}
              >
                Consumable
              </span>
              <p className="mt-2 text-base font-medium">Coffee beans</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Runs out in 2 days
              </p>
            </motion.div>

            {/* Durables */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.66, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-xl border p-5"
              style={
                {
                  "--card-accent": "var(--type-durable)",
                  borderColor: "color-mix(in oklab, var(--card-accent) 20%, var(--border))",
                  backgroundColor: "color-mix(in oklab, var(--card-accent) 8%, var(--card))",
                } as React.CSSProperties
              }
            >
              <span
                className="text-xs font-medium"
                style={{ color: "var(--type-durable)" }}
              >
                Durable
              </span>
              <p className="mt-2 text-base font-medium">Running shoes</p>
              <p className="mt-1 text-sm text-muted-foreground">
                ~340 mi logged, replace soon
              </p>
            </motion.div>

            {/* Obligations — big-number treatment */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.74, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-xl border p-5"
              style={
                {
                  "--card-accent": "var(--type-obligation)",
                  borderColor: "color-mix(in oklab, var(--card-accent) 20%, var(--border))",
                  backgroundColor: "color-mix(in oklab, var(--card-accent) 8%, var(--card))",
                } as React.CSSProperties
              }
            >
              <span
                className="text-xs font-medium"
                style={{ color: "var(--type-obligation)" }}
              >
                Obligation
              </span>
              <p className="mt-2 text-base font-medium">Rent</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                $1,850<span className="text-sm font-normal text-muted-foreground">/mo</span>
              </p>
            </motion.div>
          </div>
        </div>

        {/* roadmap */}
        <RoadmapSection />

        {/* footer */}
        <FadeUp
          delay={0.9}
          className="flex items-center justify-between border-t border-border py-6 text-xs text-faint"
        >
          <span>jinseiloop.com</span>
          <a
            href="mailto:hello@jinseiloop.com"
            className="transition-colors hover:text-muted-foreground"
          >
            hello@jinseiloop.com
          </a>
        </FadeUp>
      </div>
    </main>
  );
}
