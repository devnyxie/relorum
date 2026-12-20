"use client";

import { motion } from "motion/react";
import type { FlexibleSummary } from "@/lib/bank-api";
import { cn } from "@/lib/utils";

// How the expected low splits: what wishes keep set aside, the safety cushion, and
// what's ready to move - the same bar on the Flexible card and in its sheet.
export function FlexibleAllocationBar({ flexible, className }: { flexible: FlexibleSummary; className?: string }) {
  const lowest = parseFloat(flexible.projected_low);
  if (lowest <= 0) return null;
  const setAsideShare = Math.min(parseFloat(flexible.set_aside), lowest);
  const cushionShare = Math.min(parseFloat(flexible.cushion), lowest - setAsideShare);
  const ready = Math.max(0, lowest - setAsideShare - cushionShare);
  const pct = (n: number) => `${(n / lowest) * 100}%`;
  const segments = [
    { value: setAsideShare, color: "var(--set-aside)" },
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
