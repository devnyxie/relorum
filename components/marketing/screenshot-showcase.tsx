"use client";

import Image from "next/image";
import { useRef } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "motion/react";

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

export function ScreenshotShowcase() {
  const ref = useRef<HTMLDivElement>(null);

  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const rotateX = useSpring(useTransform(my, [0, 1], [8, -8]), { stiffness: 200, damping: 20 });
  const rotateY = useSpring(useTransform(mx, [0, 1], [-8, 8]), { stiffness: 200, damping: 20 });

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    mx.set((e.clientX - rect.left) / rect.width);
    my.set((e.clientY - rect.top) / rect.height);
  }

  function handleMouseLeave() {
    mx.set(0.5);
    my.set(0.5);
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.55, ease: [0.16, 1, 0.3, 1] }}
      className="relative mx-auto w-full max-w-4xl px-4 pt-8 pb-32 sm:pt-12"
      style={{ perspective: 1600 }}
    >
      <div
        ref={ref}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="relative"
      >
        {/* Ambient glow behind both frames */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[36rem] w-[36rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/20 blur-[100px]" />

        {/* Calendar — peeking behind, static tilt */}
        <BrowserFrame className="absolute -right-10 -top-10 hidden w-[80%] rotate-[8deg] opacity-90 sm:block sm:-right-14 sm:-top-12 md:w-[76%]">
          <Image
            src="/screenshots/calendar.png"
            alt="JinseiLoop calendar view"
            width={1440}
            height={900}
            className="w-full"
          />
        </BrowserFrame>

        {/* Home — front, mouse-tilt */}
        <motion.div
          style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
          className="relative z-10 mx-auto w-[82%] sm:w-[72%]"
        >
          <BrowserFrame>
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
      </div>
    </motion.div>
  );
}
