"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { ScreenshotShowcase, type ScreenshotView } from "./screenshot-showcase";
import { RoadmapSection } from "./roadmap-section";
import { WaitlistForm } from "./waitlist-form";
import { ReceiptConcept } from "./concept-drafts/receipt";
import { EvidenceBoardConcept } from "./concept-drafts/evidence-board";
import { PhilosopherConcept } from "./concept-drafts/philosopher";
import { TornCalendarPageConcept } from "./concept-drafts/torn-calendar-page";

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

// A sample statement, not a features grid — the point is to show the four
// item types (subscription/obligation/consumable/durable) the way Relorum
// itself would actually total them, not as four disconnected feature cards.
const ledgerItems = [
  {
    name: "Netflix",
    type: "Subscription",
    color: "var(--type-subscription)",
    amount: "$15.49",
    note: "renews in 12 days",
  },
  {
    name: "Rent",
    type: "Obligation",
    color: "var(--type-obligation)",
    amount: "$1,850.00",
    note: "due in 3 weeks",
  },
  {
    name: "Coffee beans",
    type: "Consumable",
    color: "var(--type-consumable)",
    amount: null,
    note: "runs out in 2 days",
  },
  {
    name: "Running shoes",
    type: "Durable",
    color: "var(--type-durable)",
    amount: null,
    note: "~340 mi logged, replace soon",
  },
];

const ledgerTotal = ledgerItems.reduce(
  (sum, item) =>
    item.amount ? sum + Number(item.amount.replace(/[^0-9.]/g, "")) : sum,
  0,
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
        {/* <ReceiptConcept items={ledgerItems} total={ledgerTotal} />
        <TornCalendarPageConcept items={ledgerItems} /> */}

        {/* <div className="border-t border-border/40">
          <EvidenceBoardConcept items={ledgerItems} />
        </div> */}

        {/* <div className="border-t border-border/40">
          <PhilosopherConcept />
        </div> */}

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
