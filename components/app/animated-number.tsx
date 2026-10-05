"use client";

import { useEffect } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { formatPrice } from "@/lib/domain";

// A money figure that counts to its value on first view and tweens whenever
// it changes. Reduced motion shows the value immediately.
export function AnimatedNumber({
  value,
  currency,
  delay = 0,
}: {
  value: number;
  currency: string;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  const motionValue = useMotionValue(reduce ? value : 0);
  const text = useTransform(motionValue, (v) => formatPrice(v, currency));

  useEffect(() => {
    if (reduce) {
      motionValue.set(value);
      return;
    }
    const controls = animate(motionValue, value, { duration: 0.9, delay, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [value, delay, reduce, motionValue]);

  return <motion.span>{text}</motion.span>;
}
