"use client";

// Design concept, currently the live version rendered on the marketing page
// (imported by components/marketing/coming-soon.tsx) — the first "artistic"
// treatment, before the evidence board and philosopher were added alongside
// it. Kept here as its own file, same as the other concepts.
//
// Concept: "the receipt" — a torn, tilted thermal-paper receipt printed in
// mono type, listing the four recurring items and a running total, with a
// hand-drawn circle around the number and a barcode flourish at the bottom.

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

export function ReceiptConcept({
  items,
  total,
}: {
  items: ConceptLedgerItem[];
  total: number;
}) {
  return (
    <div className="py-24">
      <FadeUp className="mx-auto max-w-md text-center">
        <h2 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
          Everything that quietly repeats.
        </h2>
        <p className="mt-3 text-sm text-muted-foreground sm:text-base">
          A sample month, exactly as Relorum sees it.
        </p>
      </FadeUp>

      <div className="relative mt-14 flex justify-center">
        {/* a warm spotlight behind the one lit object on an otherwise
            dark page — staged, not accidental */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f2ede2]/6 blur-3xl" />

        <motion.div
          initial={{ opacity: 0, y: 24, rotate: -6 }}
          whileInView={{ opacity: 1, y: 0, rotate: -2 }}
          whileHover={{ rotate: 0, y: -4 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-90 font-mono text-[#2a2216]"
          style={{ filter: "drop-shadow(0 24px 32px rgba(0,0,0,0.45))" }}
        >
          <div className="rounded-t-sm bg-[#f2ede2] px-6 pb-5 pt-7">
            <div className="text-center">
              <p className="text-sm font-semibold uppercase tracking-[0.2em]">
                Relorum
              </p>
              <p className="mt-1 text-caption2 text-[#2a2216]/60">
                Recurring statement · this month
              </p>
            </div>

            <div className="mt-5 border-t border-dashed border-[#2a2216]/25 pt-4">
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
                  className="flex items-start justify-between gap-3 py-2 text-footnote"
                >
                  <span className="flex min-w-0 items-baseline gap-1.5">
                    <span
                      className="size-1.5 shrink-0 -translate-y-px rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {item.name}
                      </span>
                      <span className="block text-caption2 text-[#2a2216]/55">
                        {item.type} · {item.note}
                      </span>
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {item.amount ?? "—"}
                  </span>
                </motion.div>
              ))}
            </div>

            <div className="relative mt-2 border-t border-dashed border-[#2a2216]/25 pt-4">
              <div className="flex items-baseline justify-between">
                <span className="text-caption2 uppercase tracking-wider text-[#2a2216]/60">
                  Total, quietly
                </span>
                <span className="text-xl font-semibold tabular-nums">
                  $
                  {total.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
              {/* hand-drawn circle, like someone actually looked at this
                  number and reacted to it */}
              <svg
                viewBox="0 0 160 56"
                className="pointer-events-none absolute -right-3 bottom-1 h-12 w-36"
                fill="none"
              >
                <path
                  d="M8 30C6 16 34 6 78 7c46 1 76 8 74 24-2 15-38 22-80 20C30 50 10 44 8 30Z"
                  stroke="#b3412c"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              </svg>
            </div>

            <p className="mt-5 text-center text-caption2 leading-relaxed text-[#2a2216]/50">
              no typing required · thank you for not
              <br />
              thinking about this yourself
            </p>

            {/* barcode flourish */}
            <div className="mt-4 flex h-6 items-stretch justify-center gap-0.5">
              {[2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 1, 3, 2, 1].map(
                (w, i) => (
                  <span key={i} className="bg-[#2a2216]/70" style={{ width: w }} />
                ),
              )}
            </div>
          </div>

          {/* torn perforated edge */}
          <div
            className="h-4 bg-[#f2ede2]"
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
