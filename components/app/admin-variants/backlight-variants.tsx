"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { formatPrice } from "@/lib/domain";
import { VariantGroup } from "./variant-group";

const BLUE = "var(--accent)";
const GREEN = "var(--type-consumable)";
const INDIGO = "var(--type-subscription)";
const PINK = "var(--type-obligation)";

export type Trend = "less" | "more";
export interface BacklightOptions {
  trend: Trend;
}

const drift = (seconds: number, delay = 0) => ({
  duration: seconds,
  delay,
  repeat: Infinity,
  repeatType: "mirror" as const,
  ease: "easeInOut" as const,
});

// Every backdrop only moves transform/opacity, and stands still for reduced motion.
function useMove() {
  const reduce = useReducedMotion();
  return (frames: Record<string, number[]>, transition: ReturnType<typeof drift>) =>
    reduce ? undefined : { animate: frames, transition };
}

const glow = (color: string, shape: string, strength = 38) =>
  `radial-gradient(${shape}, color-mix(in oklab, ${color} ${strength}%, transparent), transparent 70%)`;

// Spotlight: one wide glow from the top edge that breathes.
function Spotlight() {
  const move = useMove();
  return (
    <motion.div
      aria-hidden
      className="absolute inset-x-0 top-0 h-3/4"
      style={{ background: glow(BLUE, "60% 100% at 50% 0%") }}
      {...move({ opacity: [0.55, 1, 0.55] }, drift(7))}
    />
  );
}

// Horizon: a glow band rising from the bottom edge.
function Horizon() {
  const move = useMove();
  return (
    <motion.div
      aria-hidden
      className="absolute inset-x-0 bottom-0 h-2/3"
      style={{ background: glow(GREEN, "70% 100% at 50% 100%") }}
      {...move({ opacity: [0.6, 1, 0.6], scaleY: [0.92, 1.05, 0.92] }, drift(8))}
    />
  );
}

function RibbonShape({
  id,
  className,
  seconds,
  delay = 0,
  reverse = false,
  opacity = 0.5,
}: {
  id: string;
  className: string;
  seconds: number;
  delay?: number;
  reverse?: boolean;
  opacity?: number;
}) {
  const move = useMove();
  const [a, b] = reverse ? [INDIGO, BLUE] : [BLUE, INDIGO];
  return (
    <motion.svg
      aria-hidden
      viewBox="0 0 800 200"
      preserveAspectRatio="none"
      className={`absolute -left-1/4 h-32 w-[150%] blur-xl ${className}`}
      style={{ opacity }}
      {...move({ x: reverse ? [120, 0] : [0, 120] }, drift(seconds, delay))}
    >
      <defs>
        <linearGradient id={id} x1="0" x2="1">
          <stop offset="0" stopColor={a} />
          <stop offset="0.5" stopColor={GREEN} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
      </defs>
      <path d="M0 110 C 120 30, 240 190, 400 100 S 680 30, 800 110 L800 150 C 680 80, 520 170, 400 140 S 120 80, 0 150 Z" fill={`url(#${id})`} />
    </motion.svg>
  );
}

// Ribbon: a blurred wave gliding sideways.
function Ribbon() {
  return <RibbonShape id="ribbon-single" className="top-6" seconds={13} />;
}

// Twin ribbons: two waves passing each other in opposite directions.
function TwinRibbons() {
  return (
    <>
      <RibbonShape id="ribbon-a" className="top-2" seconds={15} opacity={0.4} />
      <RibbonShape id="ribbon-b" className="top-16" seconds={19} delay={2} reverse opacity={0.3} />
    </>
  );
}

// Diagonal: blue from the top-left, green from the bottom-right, breathing out of phase.
function Diagonal() {
  const move = useMove();
  return (
    <>
      <motion.div
        aria-hidden
        className="absolute inset-0"
        style={{ background: glow(BLUE, "55% 70% at 0% 0%", 42) }}
        {...move({ opacity: [0.5, 1, 0.5] }, drift(9))}
      />
      <motion.div
        aria-hidden
        className="absolute inset-0"
        style={{ background: glow(GREEN, "55% 70% at 100% 100%", 36) }}
        {...move({ opacity: [1, 0.5, 1] }, drift(9))}
      />
    </>
  );
}

// Veil: soft vertical bands of light, like sun through blinds, sliding slowly.
function Veil() {
  const move = useMove();
  const band = `color-mix(in oklab, ${BLUE} 24%, transparent)`;
  return (
    <motion.div
      aria-hidden
      className="absolute inset-y-0 -inset-x-1/4 blur-2xl"
      style={{ background: `repeating-linear-gradient(100deg, transparent 0, ${band} 7%, transparent 14%, transparent 21%)` }}
      {...move({ x: [-50, 50] }, drift(16))}
    />
  );
}

// Halo: a base glow with rings that expand and fade, like a slow sonar.
function Halo() {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden className="absolute inset-x-0 top-0 h-3/4">
      <div className="absolute inset-0" style={{ background: glow(BLUE, "45% 80% at 50% 0%", 26) }} />
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="absolute left-1/2 -top-24 size-72 -translate-x-1/2 rounded-full border"
          style={{ borderColor: `color-mix(in oklab, ${BLUE} 55%, transparent)` }}
          initial={{ scale: 0.7, opacity: reduce ? 0.12 : 0 }}
          animate={reduce ? undefined : { scale: [0.7, 1.9], opacity: [0.35, 0] }}
          transition={{ duration: 9, delay: i * 3, repeat: Infinity, ease: "easeOut" }}
        />
      ))}
    </div>
  );
}

const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

// Grain: a very slow gradient wash with film grain on top, so the glow never bands.
function Grain() {
  const move = useMove();
  return (
    <>
      <motion.div
        aria-hidden
        className="absolute -inset-1/4"
        style={{
          background: [glow(BLUE, "40% 45% at 25% 20%", 40), glow(INDIGO, "40% 45% at 75% 15%", 34), glow(GREEN, "35% 40% at 55% 55%", 22)].join(","),
        }}
        {...move({ x: [-24, 24], y: [8, -8] }, drift(26))}
      />
      <div aria-hidden className="absolute inset-0 opacity-[0.14] mix-blend-overlay" style={{ backgroundImage: GRAIN }} />
    </>
  );
}

// Time of day: the light's colour and position follow the hour, like a sun crossing the page.
const DAYPARTS = [
  { until: 5, color: INDIGO },
  { until: 9, color: "#ff9f0a" },
  { until: 17, color: BLUE },
  { until: 21, color: "#bf5af2" },
  { until: 24, color: INDIGO },
];

function TimeOfDay() {
  const [hour, setHour] = useState(12);
  useEffect(() => setHour(new Date().getHours()), []);
  const part = DAYPARTS.find((p) => hour < p.until)!;
  const x = 12 + (hour / 24) * 76;
  return (
    <motion.div
      aria-hidden
      className="absolute inset-0"
      initial={false}
      animate={{ background: glow(part.color, `45% 85% at ${x}% 0%`, 42) }}
      transition={{ duration: 1.2 }}
    />
  );
}

// Mood: the glow's colour reflects the month, green when spending is down, warm when it is up.
function Mood({ trend }: { trend: Trend }) {
  const color = trend === "less" ? GREEN : PINK;
  return (
    <motion.div
      aria-hidden
      className="absolute inset-x-0 top-0 h-3/4"
      initial={false}
      animate={{ background: glow(color, "60% 100% at 50% 0%", trend === "less" ? 34 : 30) }}
      transition={{ duration: 0.8 }}
    />
  );
}

export const BACKLIGHTS: { title: string; note: string; render: (options: BacklightOptions) => React.ReactNode }[] = [
  { title: "Spotlight", note: "One wide glow from the top edge, breathing.", render: () => <Spotlight /> },
  { title: "Horizon", note: "Green glow rising from the bottom edge.", render: () => <Horizon /> },
  { title: "Ribbon", note: "A blurred wave gliding sideways.", render: () => <Ribbon /> },
  { title: "Diagonal", note: "Blue top-left, green bottom-right, breathing out of phase.", render: () => <Diagonal /> },
  { title: "Veil", note: "Soft vertical bands of light sliding slowly.", render: () => <Veil /> },
  { title: "Twin ribbons", note: "Two waves passing each other.", render: () => <TwinRibbons /> },
  { title: "Halo", note: "A glow with rings fading outward, like slow sonar.", render: () => <Halo /> },
  { title: "Grain", note: "Slow gradient wash with film grain, never bands.", render: () => <Grain /> },
  { title: "Time of day", note: "Colour and position follow the hour: amber morning, blue day, violet evening, indigo night.", render: () => <TimeOfDay /> },
  { title: "Mood", note: "Green when you spend less than last month, warm when more.", render: ({ trend }) => <Mood trend={trend} /> },
];

function Preview({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div>
        <h3 className="text-callout font-medium text-foreground">{title}</h3>
        <p className="text-caption text-muted-foreground">{note}</p>
      </div>
      <div className="relative isolate h-56 overflow-hidden rounded-xl border border-border bg-background">
        {children}
        <div className="pointer-events-none relative flex h-full flex-col justify-between p-4">
          <span className="text-caption2 font-medium uppercase tracking-widest text-faint">Balance</span>
          <div className="flex flex-col gap-1">
            <span className="text-title1 font-semibold tabular-nums text-foreground">{formatPrice(4528.48, "PLN")}</span>
            <span className="text-caption text-muted-foreground">Spent this month {formatPrice(2140.2, "PLN")}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function BacklightVariants() {
  return (
    <VariantGroup
      title="Backlight styles"
      description="Ambient light on its own. All are slow, low-contrast and stay still under reduced motion. The full-page mockup above puts them behind the widgets."
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {BACKLIGHTS.map((b) => (
          <Preview key={b.title} title={b.title} note={b.note}>
            {b.render({ trend: "less" })}
          </Preview>
        ))}
      </div>
    </VariantGroup>
  );
}
