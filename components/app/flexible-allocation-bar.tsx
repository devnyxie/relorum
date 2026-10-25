"use client";

import { motion } from "motion/react";
import type { FlexibleSummary } from "@/lib/bank-api";
import { cn } from "@/lib/utils";

// How the expected low splits: what goals keep, the safety cushion, and
// what's ready to move - the same bar on the Flexible card and in its sheet.
export function FlexibleAllocationBar({ flexible, className }: { flexible: FlexibleSummary; className?: string }) {
  const lowest = parseFloat(flexible.projected_low);
  if (lowest <= 0) return null;
  const goalsShare = Math.min(parseFloat(flexible.goals_reserve), lowest);
  const cushionShare = Math.min(parseFloat(flexible.cushion), lowest - goalsShare);
  const ready = Math.max(0, lowest - goalsShare - cushionShare);
  const pct = (n: number) => `${(n / lowest) * 100}%`;
  const segments = [
    { value: goalsShare, color: "var(--goals)" },
    { value: cushionShare, color: "var(--expected-spend)" },
    { value: ready, color: "var(--type-consumable)" },
  ].filter((seg) => seg.value > 0);

  return (
    <div className={cn("flex w-full overflow-hidden rounded-full bg-foreground/10", className)} aria-hidden>
      {segments.map((seg, i) => (
        <motion.div
          key={seg.color}
          className="h-full"
          style={{ backgroundColor: seg.color }}
          initial={{ width: 0 }}
          animate={{ width: pct(seg.value) }}
          transition={{ duration: 0.6, delay: 0.2 + i * 0.12, ease: [0.22, 1, 0.36, 1] }}
        />
      ))}
    </div>
  );
}
