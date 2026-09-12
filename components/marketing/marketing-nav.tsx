"use client";

import Link from "next/link";
import { motion } from "motion/react";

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

// Identical across every hero variant, rendered inside each variant's own
// background wrapper (not as a shared sibling) so the variant's background
// — starfield, gradient, dot-grid — extends behind the nav instead of
// stopping at a hard seam above it.
export function MarketingNav() {
  return (
    <div className="relative mx-auto w-full max-w-5xl px-6">
      <FadeUp className="flex items-center justify-between pt-8">
        <span className="flex items-center gap-2">
          <img src="/icon-light.svg" alt="" className="size-6" />
          <span className="text-sm font-medium tracking-tight">Relorum</span>
        </span>
        <span className="flex items-center gap-2">
          <Link
            href="/signin"
            className="rounded-full px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            Log in
          </Link>
          <a
            href="mailto:hello@relorum.com"
            className="rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
          >
            Contact
          </a>
          <Link
            href="/signup"
            className="rounded-full bg-foreground px-3 py-1.5 text-xs font-medium text-background transition-colors hover:opacity-90"
          >
            Sign up
          </Link>
        </span>
      </FadeUp>
    </div>
  );
}
