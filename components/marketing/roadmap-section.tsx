"use client";

import { motion, useReducedMotion } from "motion/react";
import { BellRing, Bot, Landmark } from "lucide-react";

function NotificationsIllustration({ reduceMotion }: { reduceMotion: boolean }) {
  return (
    <div className="relative flex flex-col items-center gap-2">
      <div className="flex w-max -rotate-2 items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2 opacity-55">
        <span className="h-4 w-0.5 shrink-0 rounded-full bg-type-consumable" />
        <span className="whitespace-nowrap text-caption2 text-muted-foreground">
          Coffee beans
        </span>
        <span className="whitespace-nowrap text-caption2 text-faint">
          in 2 days
        </span>
      </div>
      <motion.div
        className="flex w-max items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2 shadow-[var(--shadow-elevated)]"
        animate={reduceMotion ? { y: 0 } : { y: [0, -3, 0] }}
        transition={reduceMotion ? { duration: 0 } : { duration: 3, repeat: Infinity, ease: "easeInOut" }}
      >
        <span className="h-4 w-0.5 shrink-0 rounded-full bg-type-durable" />
        <span className="whitespace-nowrap text-caption2 text-foreground">
          Contact lenses
        </span>
        <span className="whitespace-nowrap text-caption2 text-accent">today</span>
      </motion.div>
      <div className="absolute -right-8 -top-4 flex size-7 items-center justify-center rounded-full border border-border bg-raised">
        <span className="absolute inline-flex size-full motion-safe:animate-ping rounded-full bg-primary/40" />
        <BellRing className="relative size-3.5 text-primary" />
      </div>
    </div>
  );
}

function InsightsIllustration({ reduceMotion }: { reduceMotion: boolean }) {
  return (
    <div className="flex w-full max-w-[220px] items-start gap-2 px-4">
      <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15">
        <Bot className="size-3.5 text-primary" />
      </div>
      <motion.div
        className="rounded-2xl rounded-tl-sm border border-border bg-raised px-3 py-2"
        animate={reduceMotion ? { opacity: 1, y: 0 } : { opacity: [0.6, 1, 0.6], y: [2, 0, 2] }}
        transition={reduceMotion ? { duration: 0 } : { duration: 4, repeat: Infinity, ease: "easeInOut" }}
      >
        <p className="text-caption2 leading-snug text-foreground">
          3 things you don&apos;t use
        </p>
      </motion.div>
    </div>
  );
}

function BankSyncIllustration({ reduceMotion }: { reduceMotion: boolean }) {
  return (
    <div className="flex items-center justify-center gap-3">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-card">
        <Landmark className="size-4 text-muted-foreground" />
      </div>
      <div className="relative h-1 w-16 shrink-0 overflow-hidden rounded-full bg-border-strong">
        <motion.div
          className="absolute inset-y-0 w-8 blur-[2px]"
          style={{
            background:
              "linear-gradient(90deg, transparent, var(--primary), transparent)",
          }}
          initial={{ left: "-2rem" }}
          animate={reduceMotion ? { left: "1rem" } : { left: ["-2rem", "4rem"] }}
          transition={
            reduceMotion
              ? { duration: 0 }
              : { duration: 1.8, repeat: Infinity, ease: "easeInOut" }
          }
        />
      </div>
      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-card">
        <img src="/icon-light.svg" alt="" className="size-4" />
      </div>
    </div>
  );
}

const roadmap = [
  {
    label: "Smart notifications",
    blurb:
      "A background job checks your predicted run-out dates every day and tells you exactly when something needs attention.",
    Illustration: NotificationsIllustration,
  },
  {
    label: "AI insights",
    blurb:
      "Ask in plain language what you're paying for, catch price hikes, and find subscriptions you forgot to cancel.",
    Illustration: InsightsIllustration,
  },
  {
    label: "Bank sync",
    blurb:
      "Connect via Open Banking so recurring subscriptions log themselves, no typing required to get started.",
    Illustration: BankSyncIllustration,
  },
];

export function RoadmapSection() {
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = Boolean(prefersReducedMotion);

  return (
    <div className="pb-24">
      <motion.p
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.5 }}
        className="mb-10 text-center text-sm font-medium tracking-tight text-muted-foreground"
      >
        What&apos;s coming
      </motion.p>

      <div className="relative grid grid-cols-1 gap-10 sm:grid-cols-3 sm:gap-6">
        {/* connecting line — horizontal on desktop, vertical on mobile */}
        <div
          aria-hidden
          className="absolute left-[16.67%] right-[16.67%] top-1.5 hidden h-px bg-linear-to-r from-border via-border-strong to-border sm:block"
        />
        <div
          aria-hidden
          className="absolute bottom-6 left-1/2 top-1.5 hidden w-px -translate-x-1/2 bg-border max-sm:block"
        />

        {roadmap.map((item, i) => (
          <motion.div
            key={item.label}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{
              duration: 0.6,
              delay: i * 0.08,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="relative flex flex-col items-center gap-4 text-center"
          >
            <span className="relative z-10 size-3 shrink-0 rounded-full bg-primary ring-4 ring-background" />
            <div className="flex h-32 w-full items-center justify-center rounded-xl border border-border bg-card">
              <item.Illustration reduceMotion={reduceMotion} />
            </div>
            <div>
              <h3 className="text-base font-semibold">{item.label}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">
                {item.blurb}
              </p>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
