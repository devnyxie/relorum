"use client";

import { motion, useReducedMotion } from "motion/react";

const RIBBON = "M0 110 C 120 30, 240 190, 400 100 S 680 30, 800 110 L800 150 C 680 80, 520 170, 400 140 S 120 80, 0 150 Z";

// A slow blurred wave behind the top of a page. Sits behind the page content
// (the parent needs `relative isolate`), takes no pointer events, and stands
// still under reduced motion.
export function RibbonBackdrop() {
  const reduce = useReducedMotion();
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-80 overflow-hidden [mask-image:linear-gradient(to_bottom,black_45%,transparent)]"
    >
      <motion.svg
        viewBox="0 0 800 200"
        preserveAspectRatio="none"
        className="absolute left-[-25%] top-6 h-40 w-[150%] opacity-45 blur-xl"
        animate={reduce ? undefined : { x: [0, 120] }}
        transition={{ duration: 13, repeat: Infinity, repeatType: "mirror", ease: "easeInOut" }}
      >
        <defs>
          <linearGradient id="page-ribbon" x1="0" x2="1">
            <stop offset="0" stopColor="var(--accent)" />
            <stop offset="0.5" stopColor="var(--type-consumable)" />
            <stop offset="1" stopColor="var(--type-subscription)" />
          </linearGradient>
        </defs>
        <path d={RIBBON} fill="url(#page-ribbon)" />
      </motion.svg>
    </div>
  );
}
