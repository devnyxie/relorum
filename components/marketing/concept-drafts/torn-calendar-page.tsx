"use client";

// Saved design concept, not currently rendered on the marketing page (see
// components/marketing/coming-soon.tsx for what's actually live). Kept here
// in case the direction gets picked up again later.
//
// Concept: "the torn calendar page" — a desk calendar page for one day,
// listing the four recurring items as that day's events, torn off at the
// bottom edge.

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

export function TornCalendarPageConcept({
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

      <div className="relative mt-14 flex justify-center">
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f7f5f0]/6 blur-3xl" />

        <motion.div
          initial={{ opacity: 0, y: 24, rotate: 4 }}
          whileInView={{ opacity: 1, y: 0, rotate: 2 }}
          whileHover={{ rotate: 0, y: -4 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-xs"
          style={{ filter: "drop-shadow(0 24px 32px rgba(0,0,0,0.45))" }}
        >
          <div className="rounded-t-sm bg-[#f7f5f0] px-6 pb-6 pt-5 text-[#2a2216]">
            <div className="mb-4 flex justify-center gap-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <span key={i} className="size-2 rounded-full bg-[#2a2216]/20" />
              ))}
            </div>
            <p className="text-center text-xs font-medium uppercase tracking-widest text-[#b3412c]">
              September
            </p>
            <p className="text-center font-mono text-6xl font-bold leading-none">
              17
            </p>
            <p className="text-center text-xs uppercase tracking-widest text-[#2a2216]/50">
              Thursday
            </p>

            <div className="mt-5 space-y-3 border-t border-dashed border-[#2a2216]/25 pt-4">
              {items.map((item, i) => (
                <motion.div
                  key={item.name}
                  initial={{ opacity: 0, x: -6 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, margin: "-80px" }}
                  transition={{
                    duration: 0.5,
                    delay: 0.15 + i * 0.08,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="flex items-center gap-2 text-footnote"
                >
                  <span
                    className="size-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="font-medium">{item.name}</span>
                  <span className="ml-auto shrink-0 text-caption2 text-[#2a2216]/55">
                    {item.amount ?? item.note}
                  </span>
                </motion.div>
              ))}
            </div>
          </div>

          <div
            className="h-4 bg-[#f7f5f0]"
            style={{
              clipPath:
                "polygon(0% 0%,100% 0%,100% 35%,92% 100%,84% 35%,76% 100%,68% 35%,60% 100%,52% 35%,44% 100%,36% 35%,28% 100%,20% 35%,12% 100%,4% 35%,0% 100%)",
            }}
          />
        </motion.div>
      </div>
    </div>
  );
}
