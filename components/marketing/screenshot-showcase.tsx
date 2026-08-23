"use client";

import Image from "next/image";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

export function ScreenshotShowcase({
  className,
  src = "/screenshots/home.png",
  alt = "JinseiLoop home dashboard",
}: {
  className?: string;
  src?: string;
  alt?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.55, ease: [0.16, 1, 0.3, 1] }}
      className={cn("relative", className)}
    >
      {/* Ambient glow behind the frame — scaled down on mobile so the fixed
          blur radius doesn't read as a hard ring around a narrow frame */}
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/20 blur-[50px] sm:h-80 sm:w-80 sm:blur-[80px] lg:h-[42rem] lg:w-[42rem] lg:blur-[110px]" />

      <div className="relative z-10 rounded-[28px] border border-border bg-raised p-3 shadow-[var(--shadow-elevated)] sm:p-4">
        <div className="overflow-hidden rounded-xl">
          <Image
            src={src}
            alt={alt}
            width={1440}
            height={900}
            priority
            className="w-full"
          />
        </div>
      </div>
    </motion.div>
  );
}
