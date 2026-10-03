"use client";

// Design concept, currently the live version rendered on the marketing page
// (imported by components/marketing/coming-soon.tsx). Kept here as its own
// file alongside the other concepts that were tried and set aside.
//
// Concept: "even philosophers forget" — a black-and-white classical
// engraving (public/philosopher.png), inverted to glow in white against the
// dark page, annotated like someone circled details in the artwork.

import Image from "next/image";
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

export function PhilosopherConcept() {
  return (
    <div className="py-20">
      <FadeUp className="mx-auto max-w-md text-center">
        <h2 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
          Even philosophers forget.
        </h2>
      </FadeUp>

      <div className="relative mx-auto mt-14 flex max-w-lg flex-col items-center px-16">
        <div className="pointer-events-none absolute left-1/2 top-[35%] h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/5 blur-3xl" />

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          className="relative"
        >
          <Image
            src="/philosopher.png"
            alt="A classical black-and-white engraving of a philosopher resting his arm on a stack of books beside a tied coin purse"
            width={1312}
            height={1199}
            className="relative h-64 w-auto object-contain sm:h-80"
            style={{ filter: "invert(1) brightness(1.05)" }}
          />

          <div className="absolute left-[2%] top-[70%] hidden h-px w-14 -translate-y-1/2 bg-foreground/25 sm:block" />
          <p className="absolute -left-40 top-[64%] hidden w-36 text-right text-caption2 italic text-muted-foreground sm:block">
            his book subscription — lapsed 3 months ago
          </p>

          <div className="absolute right-[0%] top-[70%] hidden h-px w-14 -translate-y-1/2 bg-foreground/25 sm:block" />
          <p className="absolute -right-40 top-[65%] hidden w-36 text-caption2 italic text-muted-foreground sm:block">
            the coin purse — debited like clockwork
          </p>
        </motion.div>

        <FadeUp delay={0.2} className="mt-10 text-center">
          <p className="font-heading text-lg italic text-foreground/90">
            &ldquo;Even a man of books forgets what he pays for.&rdquo;
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            — attributed to nobody in particular
          </p>
        </FadeUp>
      </div>
    </div>
  );
}
