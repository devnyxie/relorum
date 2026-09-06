"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import {
  SiAirbnb,
  SiHbo,
  SiIcloud,
  SiNetflix,
  SiPlaystation,
  SiSpotify,
  SiYoutube,
  SiAppletv,
  SiUbereats,
} from "@icons-pack/react-simple-icons";
import { ScreenshotShowcase, type ScreenshotView } from "./screenshot-showcase";
import { RoadmapSection } from "./roadmap-section";
import { WaitlistForm } from "./waitlist-form";
import {
  SubscriptionArt,
  ConsumableArt,
  DurableArt,
  ObligationArt,
} from "./bento-art";

// Nav-item positions (% of the screenshot image) are stable across every
// view since they share the same sidebar chrome — add a new view here (plus
// its screenshot in public/screenshots/) to extend the cursor demo.
const heroScreenshotViews: ScreenshotView[] = [
  {
    id: "home",
    label: "Home",
    image: "/screenshots/home.png",
    alt: "JinseiLoop home dashboard",
    cursor: { xPct: 5.5, yPct: 8.3 },
  },
  {
    id: "items",
    label: "Items",
    image: "/screenshots/items.png",
    alt: "JinseiLoop items view",
    cursor: { xPct: 5.5, yPct: 12.1 },
  },
  {
    id: "calendar",
    label: "Calendar",
    image: "/screenshots/calendar.png",
    alt: "JinseiLoop calendar view",
    cursor: { xPct: 5.5, yPct: 15.8 },
  },
  {
    id: "expenses",
    label: "Expenses",
    image: "/screenshots/expenses.png",
    alt: "JinseiLoop expenses view",
    cursor: { xPct: 5.5, yPct: 19.5 },
  },
];

const subscriptionLogos = [
  { Icon: SiNetflix, name: "Netflix" },
  { Icon: SiSpotify, name: "Spotify" },
  { Icon: SiYoutube, name: "YouTube" },
  { Icon: SiUbereats, name: "Uber", color: "#ffffff" },
  { Icon: SiAirbnb, name: "Airbnb" },
  { Icon: SiIcloud, name: "iCloud" },
  { Icon: SiPlaystation, name: "PlayStation" },
  { Icon: SiAppletv, name: "Apple", color: "#ffffff" },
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
          <span className="flex items-center gap-2">
            <Link
              href="/signin"
              className="rounded-full px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Log in
            </Link>
            <a
              href="mailto:hello@jinseiloop.com"
              className="rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
            >
              Contact
            </a>
            <Link
              href="/signup"
              className="rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-background transition-colors hover:opacity-90"
            >
              Sign up
            </Link>
          </span>
        </FadeUp>
      </div>

      {/* hero — centered and oversized, screenshot fades out at the bottom */}
      <section className="relative flex flex-1 flex-col justify-center gap-16 py-16 lg:py-24">
        <div className="mx-auto w-full max-w-5xl px-6 text-center">
          <div className="mx-auto max-w-4xl">
            <FadeUp delay={0.05} className="flex justify-center">
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
                <span className="relative flex size-1.5">
                  <span className="absolute inline-flex size-full motion-safe:animate-ping rounded-full bg-primary opacity-75" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-primary" />
                </span>
                Now taking early access
              </span>
            </FadeUp>

            {/* <FadeUp delay={0.15} className="mt-8">
              <h1 className="font-heading text-balance text-5xl font-semibold tracking-tight sm:text-7xl lg:text-8xl">
                Track it once.
                <br />
                Forget it exists.
              </h1>
            </FadeUp> */}

            <FadeUp delay={0.15} className="mt-8">
              <h1 className="font-heading text-balance text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">
                Your money leaks in places
                <br />
                you stopped looking.
              </h1>
            </FadeUp>

            <FadeUp delay={0.28} className="mt-6">
              <p className="mx-auto max-w-xl text-balance text-lg text-muted-foreground">
                JinseiLoop tracks your subscriptions, bills, warranties, and
                everyday refills, so you never have to think about them until it
                matters.
              </p>
            </FadeUp>

            <FadeUp delay={0.4} className="mt-10 flex justify-center">
              <WaitlistForm />
            </FadeUp>
          </div>
        </div>

        <div className="px-6">
          <div
            className="relative mx-auto max-h-[560px] w-full max-w-6xl overflow-hidden"
            style={{
              maskImage:
                "linear-gradient(to bottom, black 70%, transparent 100%)",
              WebkitMaskImage:
                "linear-gradient(to bottom, black 70%, transparent 100%)",
            }}
          >
            <ScreenshotShowcase
              views={heroScreenshotViews}
              className="w-full"
            />
          </div>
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
              transition={{
                duration: 0.6,
                delay: 0.5,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="relative overflow-hidden rounded-xl border p-6 sm:col-span-3"
              style={
                {
                  "--card-accent": "var(--type-subscription)",
                  borderColor:
                    "color-mix(in oklab, var(--card-accent) 20%, var(--border))",
                  backgroundColor:
                    "color-mix(in oklab, var(--card-accent) 10%, var(--card))",
                } as React.CSSProperties
              }
            >
              <SubscriptionArt />
              <div className="relative z-10">
                <h3 className="font-heading text-lg font-semibold">
                  Every subscription, tracked.
                </h3>
                <p className="mt-1 max-w-md text-sm text-muted-foreground">
                  Netflix, Spotify, the gym, the cloud storage you forgot about.
                  If it renews, JinseiLoop already knows.
                </p>
                <div className="mt-5 flex -space-x-3">
                  {subscriptionLogos.map(({ Icon, name, color }) => (
                    <span
                      key={name}
                      title={name}
                      className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-raised border sm:size-12"
                      style={{
                        boxShadow:
                          "0 0 0 3px color-mix(in oklab, var(--card-accent) 10%, var(--card))",
                      }}
                    >
                      <Icon size={20} color={color ? color : "default"} />
                    </span>
                  ))}
                </div>
              </div>
            </motion.div>

            {/* Consumables */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.6,
                delay: 0.58,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="relative overflow-hidden rounded-xl border p-5"
              style={
                {
                  "--card-accent": "var(--type-consumable)",
                  borderColor:
                    "color-mix(in oklab, var(--card-accent) 20%, var(--border))",
                  backgroundColor:
                    "color-mix(in oklab, var(--card-accent) 8%, var(--card))",
                } as React.CSSProperties
              }
            >
              <ConsumableArt />
              <div className="relative z-10">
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
              </div>
            </motion.div>

            {/* Durables */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.6,
                delay: 0.66,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="relative overflow-hidden rounded-xl border p-5"
              style={
                {
                  "--card-accent": "var(--type-durable)",
                  borderColor:
                    "color-mix(in oklab, var(--card-accent) 20%, var(--border))",
                  backgroundColor:
                    "color-mix(in oklab, var(--card-accent) 8%, var(--card))",
                } as React.CSSProperties
              }
            >
              <DurableArt />
              <div className="relative z-10">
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
              </div>
            </motion.div>

            {/* Obligations — big-number treatment */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.6,
                delay: 0.74,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="relative overflow-hidden rounded-xl border p-5"
              style={
                {
                  "--card-accent": "var(--type-obligation)",
                  borderColor:
                    "color-mix(in oklab, var(--card-accent) 20%, var(--border))",
                  backgroundColor:
                    "color-mix(in oklab, var(--card-accent) 8%, var(--card))",
                } as React.CSSProperties
              }
            >
              <ObligationArt />
              <div className="relative z-10">
                <span
                  className="text-xs font-medium"
                  style={{ color: "var(--type-obligation)" }}
                >
                  Obligation
                </span>
                <p className="mt-2 text-base font-medium">Rent</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">
                  $1,850
                  <span className="text-sm font-normal text-muted-foreground">
                    /mo
                  </span>
                </p>
              </div>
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
          <div className="flex items-center gap-4">
            <a
              href="/legal"
              className="transition-colors hover:text-muted-foreground"
            >
              Legal
            </a>
            <a
              href="mailto:hello@jinseiloop.com"
              className="transition-colors hover:text-muted-foreground"
            >
              hello@jinseiloop.com
            </a>
          </div>
        </FadeUp>
      </div>
    </main>
  );
}
