"use client";

import { motion } from "motion/react";
import {
  Boxes,
  CalendarClock,
  RefreshCw,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";

const features = [
  {
    label: "Consumables",
    blurb: "Log it once. We'll tell you when you're about to run out.",
    icon: RefreshCw,
    color: "var(--type-consumable)",
  },
  {
    label: "Subscriptions",
    blurb: "Every recurring charge, finally in one place.",
    icon: Boxes,
    color: "var(--type-subscription)",
  },
  {
    label: "Durables",
    blurb: "Know when things wear out — before they do.",
    icon: Wrench,
    color: "var(--type-durable)",
  },
  {
    label: "Obligations",
    blurb: "Bills, renewals, deadlines. Never blindsided again.",
    icon: CalendarClock,
    color: "var(--type-obligation)",
  },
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
  return (
    <main className="relative flex min-h-screen flex-col overflow-hidden bg-background text-foreground">
      {/* ambient background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          className="absolute -top-40 left-1/2 h-[36rem] w-[36rem] -translate-x-1/2 rounded-full bg-primary/10 blur-[120px]"
          animate={{ x: [0, 40, -30, 0], y: [0, -20, 30, 0] }}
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
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-background" />
      </div>

      <div className="relative mx-auto flex w-full max-w-5xl flex-1 flex-col px-6">
        {/* nav */}
        <FadeUp className="flex items-center gap-2 pt-8">
          <img src="/icon-light.svg" alt="" className="size-6" />
          <span className="text-sm font-medium tracking-tight">JinseiLoop</span>
        </FadeUp>

        {/* hero */}
        <div className="flex flex-1 flex-col items-center justify-center py-24 text-center">
          <FadeUp delay={0.05}>
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
              <span className="relative flex size-1.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-75" />
                <span className="relative inline-flex size-1.5 rounded-full bg-primary" />
              </span>
              Building in public
            </span>
          </FadeUp>

          <FadeUp delay={0.15} className="mt-8 max-w-3xl">
            <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-6xl">
              Your money leaks in places
              <br />
              you stopped looking.
            </h1>
          </FadeUp>

          <FadeUp delay={0.28} className="mt-6 max-w-xl">
            <p className="text-balance text-lg text-muted-foreground">
              Subscriptions, refills, warranties, bills — JinseiLoop tracks
              everything that quietly repeats, so nothing sneaks past you
              again.
            </p>
          </FadeUp>

          <FadeUp delay={0.4} className="mt-10">
            <span className="font-mono text-xs tracking-tight text-faint">
              no signup yet — just watch this space
            </span>
          </FadeUp>
        </div>

        {/* feature grid */}
        <div className="grid grid-cols-1 gap-3 pb-24 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((feature, i) => (
            <motion.div
              key={feature.label}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.6,
                delay: 0.5 + i * 0.08,
                ease: [0.16, 1, 0.3, 1],
              }}
              whileHover={{ y: -2 }}
              className={cn(
                "group rounded-xl border border-border bg-card p-5 text-left transition-colors",
                "hover:border-[color-mix(in_oklab,var(--card-accent)_40%,var(--border))]",
              )}
              style={{ "--card-accent": feature.color } as React.CSSProperties}
            >
              <feature.icon
                className="size-4"
                style={{ color: feature.color }}
              />
              <h3 className="mt-3 text-sm font-medium">{feature.label}</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {feature.blurb}
              </p>
            </motion.div>
          ))}
        </div>

        {/* footer */}
        <FadeUp delay={0.9} className="flex items-center justify-between border-t border-border py-6 text-xs text-faint">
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
