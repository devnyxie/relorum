"use client";

// Design concept, currently the live version rendered on the marketing page
// (imported by components/marketing/coming-soon.tsx). Kept here as its own
// file alongside the other concepts that were tried and set aside.
//
// Concept: "the evidence board" — the four recurring items as pinned,
// scattered cards connected by a string, playing on "your money leaks in
// places you stopped looking."

import { motion } from "motion/react";

export interface ConceptLedgerItem {
  name: string;
  type: string;
  color: string;
  amount: string | null;
  note: string;
}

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

export function EvidenceBoardConcept({
  items,
}: {
  items: ConceptLedgerItem[];
}) {
  return (
    <div className="py-20">
      <FadeUp className="mx-auto max-w-md text-center">
        <h2 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
          Everything that quietly repeats.
        </h2>
      </FadeUp>

      <div className="relative mx-auto mt-16 hidden aspect-2/1 w-full max-w-2xl sm:block">
        <svg
          viewBox="0 0 200 100"
          className="pointer-events-none absolute inset-0 h-full w-full"
          preserveAspectRatio="none"
        >
          <path
            d="M24 20 L76 55 L128 15 L170 50"
            fill="none"
            stroke="rgba(240,240,240,0.2)"
            strokeWidth="0.6"
            strokeDasharray="2 2"
          />
        </svg>

        {[
          { pos: { left: "12%", top: "20%" }, rotate: -5 },
          { pos: { left: "38%", top: "55%" }, rotate: 3 },
          { pos: { left: "64%", top: "15%" }, rotate: -3 },
          { pos: { left: "85%", top: "50%" }, rotate: 5 },
        ].map((card, i) => {
          const item = items[i];
          return (
            <motion.div
              key={item.name}
              initial={{ opacity: 0, scale: 0.8 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{
                duration: 0.5,
                delay: 0.1 + i * 0.1,
                ease: [0.16, 1, 0.3, 1],
              }}
              whileHover={{ rotate: 0, scale: 1.05 }}
              className="absolute w-36 -translate-x-1/2 -translate-y-1/2 rounded-md border border-border bg-card p-3 shadow-[var(--shadow-elevated)]"
              style={{ ...card.pos, rotate: `${card.rotate}deg` }}
            >
              <span
                className="absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rounded-full border-2 border-background"
                style={{ backgroundColor: item.color }}
              />
              <p className="text-sm font-medium">{item.name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {item.amount ?? item.note}
              </p>
            </motion.div>
          );
        })}
      </div>

      {/* mobile fallback — the string-board doesn't survive a narrow
          viewport, so just stack the same cards */}
      <div className="mx-auto mt-10 flex max-w-xs flex-col gap-3 sm:hidden">
        {items.map((item) => (
          <div
            key={item.name}
            className="relative rounded-md border border-border bg-card p-3"
          >
            <span
              className="absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rounded-full border-2 border-background"
              style={{ backgroundColor: item.color }}
            />
            <p className="text-sm font-medium">{item.name}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {item.amount ?? item.note}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
