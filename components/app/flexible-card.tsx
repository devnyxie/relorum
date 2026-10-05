"use client";

import { motion, useReducedMotion } from "motion/react";
import { AnimatedNumber } from "./animated-number";
import { ChevronRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { FlexibleSummary } from "@/lib/bank-api";

const cardStyle = { "--card-spacing": "1.5rem" } as React.CSSProperties;

// The whole card is the tap target for the details sheet - a phone has no
// hover, so nothing about how the number is made can hide behind one.
export function FlexibleCard({
  flexible,
  currency,
  onOpen,
}: {
  flexible: FlexibleSummary | null;
  currency: string;
  onOpen: () => void;
}) {
  const reduceMotion = useReducedMotion();

  if (flexible === null) {
    return (
      <Card style={cardStyle} className="shadow-(--shadow-elevated)">
        <CardContent className="flex flex-col gap-1">
          <Label />
          <span className="mt-1 text-footnote leading-relaxed text-muted-foreground">
            We need a couple more weeks of history to work this out.
          </span>
        </CardContent>
      </Card>
    );
  }

  return (
    <motion.button
      type="button"
      onClick={onOpen}
      aria-label="Flexible, show details"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      className="group rounded-xl text-left transition-transform active:scale-[0.99]"
    >
      <Card style={cardStyle} className="relative h-full shadow-(--shadow-elevated)">
        {!reduceMotion && (
          <motion.span
            aria-hidden
            className="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-accent blur-3xl"
            initial={{ opacity: 0.04 }}
            animate={{ opacity: [0.04, 0.1, 0.04] }}
            transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
          />
        )}
        <CardContent className="relative flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <Label />
            <ChevronRight className="size-4 text-faint transition-transform group-hover:translate-x-0.5" />
          </div>
          <span className="mt-1 text-display font-semibold tracking-tight tabular-nums text-foreground">
            <AnimatedNumber value={parseFloat(flexible.ready_now)} currency={currency} />
          </span>
          <span className="text-caption text-muted-foreground">Yours to save without running short</span>
        </CardContent>
      </Card>
    </motion.button>
  );
}

function Label() {
  return <span className="text-caption2 font-semibold uppercase tracking-wide text-faint">Flexible</span>;
}
