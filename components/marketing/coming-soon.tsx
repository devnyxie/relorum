"use client";

import { motion } from "motion/react";
import { HeroSwitcher } from "./hero-switcher";
import { RoadmapSection } from "./roadmap-section";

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

export function ComingSoon() {
  return (
    <main className="relative flex min-h-screen flex-col overflow-hidden bg-background text-foreground">
      <HeroSwitcher />

      <div className="relative mx-auto w-full max-w-5xl flex-1 flex-col px-6">
        <RoadmapSection />

        <FadeUp
          delay={0.2}
          className="flex items-center justify-between border-t border-border py-6 pb-36 text-xs text-faint"
        >
          <span>relorum.com</span>
          <div className="flex items-center gap-4">
            <a href="/legal/terms" className="transition-colors hover:text-muted-foreground">
              Terms
            </a>
            <a href="/legal/privacy" className="transition-colors hover:text-muted-foreground">
              Privacy
            </a>
            <a
              href="mailto:hello@relorum.com"
              className="transition-colors hover:text-muted-foreground"
            >
              hello@relorum.com
            </a>
          </div>
        </FadeUp>
      </div>
    </main>
  );
}
