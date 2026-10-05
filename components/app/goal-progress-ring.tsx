"use client";

import { motion } from "motion/react";

// A goal's progress as a ring, drawn around its icon (the widget rows).
export function GoalProgressRing({
  pct,
  size = 48,
  children,
}: {
  pct: number | null;
  size?: number;
  children: React.ReactNode;
}) {
  const stroke = 4;
  const r = (size - stroke) / 2;
  const fraction = pct == null ? 0 : Math.min(100, Math.max(0, pct)) / 100;
  return (
    <span className="relative flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-foreground/10" />
        {fraction > 0 && (
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            style={{ stroke: "var(--goals)" }}
            initial={{ pathLength: 0 }}
            animate={{ pathLength: fraction }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
      </svg>
      {children}
    </span>
  );
}
