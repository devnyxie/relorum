"use client";

import Image from "next/image";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

function TrafficLights() {
  return (
    <div className="flex items-center gap-1.5 border-b border-border px-4 py-3">
      <span className="size-2.5 rounded-full bg-[#ff5f57]/70" />
      <span className="size-2.5 rounded-full bg-[#febc2e]/70" />
      <span className="size-2.5 rounded-full bg-[#28c840]/70" />
    </div>
  );
}

function BrowserFrame({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-elevated)] ${className ?? ""}`}
    >
      <TrafficLights />
      {children}
    </div>
  );
}

export function ScreenshotShowcase({ className }: { className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.55, ease: [0.16, 1, 0.3, 1] }}
      className={cn("relative", className)}
    >
      {/* Ambient glow behind the frame */}
      <div className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[42rem] w-[42rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/20 blur-[110px]" />

      <BrowserFrame className="w-full">
        <Image
          src="/screenshots/home.png"
          alt="JinseiLoop home dashboard"
          width={1440}
          height={900}
          priority
          className="w-full"
        />
      </BrowserFrame>
    </motion.div>
  );
}
