"use client";

import { motion } from "motion/react";

// No outline - the track alone reads as the bar's extent. Fill is
// var(--goals), goals' one identity color. Grows from empty on first view and
// tweens on change (MotionConfig turns that off for reduced motion).
export function GoalProgressBar({
  progress,
  target,
  className = "h-1 w-full",
}: {
  progress: number;
  target: number;
  className?: string;
}) {
  const percent = target > 0 ? Math.max(0, Math.min(100, (progress / target) * 100)) : 0;
  return (
    <div
      className={`overflow-hidden rounded-full bg-foreground/10 ${className}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
    >
      <motion.div
        className="h-full rounded-full"
        style={{ backgroundColor: "var(--goals)" }}
        initial={{ width: 0 }}
        animate={{ width: `${percent}%` }}
        transition={{ duration: 0.7, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}
