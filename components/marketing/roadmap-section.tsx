"use client";

import { motion } from "motion/react";
import { BellRing, Bot, Landmark } from "lucide-react";

function NotificationsIllustration() {
  return (
    <div className="relative flex flex-col items-center gap-2">
      <div className="flex w-max -rotate-2 items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2 opacity-55">
        <span className="h-4 w-0.5 shrink-0 rounded-full bg-type-consumable" />
        <span className="whitespace-nowrap text-[11px] text-muted-foreground">
          Coffee beans
        </span>
        <span className="whitespace-nowrap text-[10px] text-faint">
          in 2 days
        </span>
      </div>
      <motion.div
        className="flex w-max items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2 shadow-[var(--shadow-elevated)]"
        animate={{ y: [0, -3, 0] }}
        transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
      >
        <span className="h-4 w-0.5 shrink-0 rounded-full bg-type-durable" />
        <span className="whitespace-nowrap text-[11px] text-foreground">
          Contact lenses
        </span>
        <span className="whitespace-nowrap text-[10px] text-accent">today</span>
      </motion.div>
      <div className="absolute -right-8 -top-4 flex size-7 items-center justify-center rounded-full border border-border bg-raised">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/40" />
        <BellRing className="relative size-3.5 text-primary" />
      </div>
    </div>
  );
}

function InsightsIllustration() {
  return (
    <div className="flex w-full max-w-[220px] items-start gap-2 px-4">
      <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15">
        <Bot className="size-3.5 text-primary" />
      </div>
      <motion.div
        className="rounded-2xl rounded-tl-sm border border-border bg-raised px-3 py-2"
        animate={{ opacity: [0.6, 1, 0.6], y: [2, 0, 2] }}
        transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
      >
        <p className="text-[11px] leading-snug text-foreground">
          3 things you don&apos;t use
        </p>
      </motion.div>
    </div>
  );
}

function BankSyncIllustration() {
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
          animate={{ left: ["-2rem", "4rem"] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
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
      "A background job scans predicted dates against today and tells you exactly when something's about to run out — no averaging on the fly, always fresh.",
    icon: BellRing,
    Illustration: NotificationsIllustration,
  },
  {
    label: "AI insights",
    blurb:
      'An MCP server exposes your expenses to an AI agent: flag price hikes, spot unused subscriptions, answer "what am I paying for that I don\'t use?"',
    icon: Bot,
    Illustration: InsightsIllustration,
  },
  {
    label: "Bank sync",
    blurb:
      "Connect via Open Banking so recurring subscriptions log themselves — no typing required to get started.",
    icon: Landmark,
    Illustration: BankSyncIllustration,
  },
];

export function RoadmapSection() {
  return (
    <div className="pb-24">
      <motion.h2
        initial={{ opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.5 }}
        className="mb-4 text-center text-sm font-medium tracking-tight text-muted-foreground"
      >
        What's coming
      </motion.h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
            className="overflow-hidden rounded-2xl border border-border bg-card text-left"
          >
            <div className="relative flex h-40 items-center justify-center overflow-hidden border-b border-border bg-surface">
              <motion.div
                className="pointer-events-none absolute -right-8 -top-8 size-32 rounded-full bg-primary/25 blur-2xl"
                animate={{ opacity: [0.25, 0.6, 0.25] }}
                transition={{
                  duration: 5 + i * 0.6,
                  repeat: Infinity,
                  ease: "easeInOut",
                  delay: i * 0.4,
                }}
              />
              <div className="relative">
                <item.Illustration />
              </div>
            </div>
            <div className="p-5">
              <div className="flex items-center justify-between">
                <item.icon className="size-4 text-muted-foreground" />
                <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-faint">
                  Planned
                </span>
              </div>
              <h3 className="mt-3 text-base font-semibold">{item.label}</h3>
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
