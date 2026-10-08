"use client";

import { motion, useReducedMotion } from "motion/react";
import { formatPrice } from "@/lib/domain";
import { VariantGroup } from "./variant-group";

const BLUE = "var(--accent)";
const GREEN = "var(--type-consumable)";
const INDIGO = "var(--type-subscription)";

const drift = (seconds: number, delay = 0) => ({
  duration: seconds,
  delay,
  repeat: Infinity,
  repeatType: "mirror" as const,
  ease: "easeInOut" as const,
});

// Every backdrop only moves transform/opacity (the morphing one animates a path),
// and stands still for reduced motion.
function useMove() {
  const reduce = useReducedMotion();
  return (frames: Record<string, number[] | string[]>, transition: ReturnType<typeof drift>) =>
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

// Still glow: Spotlight without the breathing. The recommended page light.
function StillGlow() {
  return (
    <div aria-hidden className="absolute inset-x-0 top-0 h-3/4" style={{ background: glow(BLUE, "60% 100% at 50% 0%", 28) }} />
  );
}

export const STILL_GLOW_TITLE = "Still glow";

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

const RIBBON = "M0 110 C 120 30, 240 190, 400 100 S 680 30, 800 110 L800 150 C 680 80, 520 170, 400 140 S 120 80, 0 150 Z";
const RIBBON_ALT = "M0 90 C 140 170, 260 20, 400 120 S 660 170, 800 90 L800 140 C 660 200, 540 70, 400 150 S 140 60, 0 140 Z";

function Gradient({ id, from = BLUE, to = INDIGO }: { id: string; from?: string; to?: string }) {
  return (
    <defs>
      <linearGradient id={id} x1="0" x2="1">
        <stop offset="0" stopColor={from} />
        <stop offset="0.5" stopColor={GREEN} />
        <stop offset="1" stopColor={to} />
      </linearGradient>
    </defs>
  );
}

function RibbonShape({
  id,
  className,
  seconds,
  delay = 0,
  reverse = false,
  opacity = 0.5,
  extra = {},
}: {
  id: string;
  className: string;
  seconds: number;
  delay?: number;
  reverse?: boolean;
  opacity?: number;
  extra?: Record<string, number[]>;
}) {
  const move = useMove();
  return (
    <motion.svg
      aria-hidden
      viewBox="0 0 800 200"
      preserveAspectRatio="none"
      className={`absolute -left-1/4 h-32 w-[150%] blur-xl ${className}`}
      style={{ opacity }}
      {...move({ x: reverse ? [120, 0] : [0, 120], ...extra }, drift(seconds, delay))}
    >
      <Gradient id={id} from={reverse ? INDIGO : BLUE} to={reverse ? BLUE : INDIGO} />
      <path d={RIBBON} fill={`url(#${id})`} />
    </motion.svg>
  );
}

// Ribbon: a blurred wave gliding sideways.
function Ribbon() {
  return <RibbonShape id="ribbon-single" className="top-6" seconds={13} />;
}

// Silk: three translucent waves at different depths and speeds, tilted a little.
function Silk() {
  return (
    <>
      <RibbonShape id="silk-a" className="-top-2 -rotate-3" seconds={18} opacity={0.28} />
      <RibbonShape id="silk-b" className="top-10 rotate-2" seconds={14} delay={2} reverse opacity={0.38} />
      <RibbonShape id="silk-c" className="top-24 -rotate-1" seconds={22} delay={4} opacity={0.22} />
    </>
  );
}

// Morph: one ribbon whose own outline slowly changes shape, so it undulates.
function Morph() {
  const move = useMove();
  return (
    <motion.svg
      aria-hidden
      viewBox="0 0 800 200"
      preserveAspectRatio="none"
      className="absolute -left-[10%] top-8 h-36 w-[120%] opacity-50 blur-xl"
    >
      <Gradient id="morph" />
      <motion.path d={RIBBON} fill="url(#morph)" {...move({ d: [RIBBON, RIBBON_ALT] }, drift(9))} />
    </motion.svg>
  );
}

const STRANDS = [
  "M0 60 C 160 10, 300 130, 460 70 S 700 20, 800 80",
  "M0 85 C 140 40, 320 150, 480 90 S 720 40, 800 100",
  "M0 110 C 180 70, 280 170, 440 115 S 690 70, 800 120",
  "M0 135 C 150 100, 340 180, 500 130 S 710 100, 800 140",
];

// Strands: thin streams of light flowing in parallel, like long hair.
function Strands() {
  const move = useMove();
  return (
    <svg aria-hidden viewBox="0 0 800 200" preserveAspectRatio="none" className="absolute -left-[5%] top-4 h-48 w-[110%] blur-[2px]">
      <Gradient id="strands" />
      {STRANDS.map((d, i) => (
        <motion.path
          key={d}
          d={d}
          fill="none"
          stroke="url(#strands)"
          strokeWidth={2.5 - i * 0.3}
          strokeLinecap="round"
          opacity={0.55 - i * 0.07}
          {...move({ x: [-30 + i * 10, 30 - i * 10], y: [0, i % 2 ? 10 : -10] }, drift(11 + i * 3, i))}
        />
      ))}
    </svg>
  );
}

// Curtains: soft vertical strips hanging from the top edge and swaying, like aurora.
function Curtains() {
  const move = useMove();
  const strips = [
    { left: "8%", color: BLUE, w: "7rem", s: 8 },
    { left: "30%", color: GREEN, w: "9rem", s: 11 },
    { left: "55%", color: INDIGO, w: "8rem", s: 9 },
    { left: "76%", color: BLUE, w: "6rem", s: 12 },
  ];
  return (
    <>
      {strips.map((c, i) => (
        <motion.div
          key={c.left}
          aria-hidden
          className="absolute top-0 h-4/5 origin-top blur-2xl"
          style={{
            left: c.left,
            width: c.w,
            background: `linear-gradient(to bottom, color-mix(in oklab, ${c.color} 42%, transparent), transparent)`,
          }}
          {...move({ skewX: [-10, 10], opacity: [0.5, 0.9, 0.5] }, drift(c.s, i))}
        />
      ))}
    </>
  );
}

// Sweep: one wide diagonal band of light slowly crossing the page.
function Sweep() {
  const move = useMove();
  return (
    <div aria-hidden className="absolute inset-0 -rotate-12 scale-150">
      <motion.div
        className="absolute inset-x-0 top-1/4 h-24 blur-2xl"
        style={{ background: `linear-gradient(90deg, transparent, color-mix(in oklab, ${BLUE} 40%, transparent), color-mix(in oklab, ${GREEN} 30%, transparent), transparent)` }}
        {...move({ x: [-200, 200] }, drift(15))}
      />
      <motion.div
        className="absolute inset-x-0 top-1/2 h-10 blur-xl"
        style={{ background: `linear-gradient(90deg, transparent, color-mix(in oklab, ${INDIGO} 38%, transparent), transparent)` }}
        {...move({ x: [160, -160] }, drift(19, 2))}
      />
    </div>
  );
}

// Twist: a ribbon that turns over on itself as it travels.
function Twist() {
  return <RibbonShape id="twist" className="top-8 origin-center" seconds={12} opacity={0.5} extra={{ scaleY: [1, -0.4, 1] }} />;
}

export const BACKLIGHTS: { title: string; note: string; render: () => React.ReactNode }[] = [
  { title: STILL_GLOW_TITLE, note: "One wide accent glow from the top edge, not moving. The pick.", render: () => <StillGlow /> },
  { title: "Spotlight", note: "One wide glow from the top edge, breathing.", render: () => <Spotlight /> },
  { title: "Horizon", note: "Green glow rising from the bottom edge.", render: () => <Horizon /> },
  { title: "Ribbon", note: "A blurred wave gliding sideways.", render: () => <Ribbon /> },
  { title: "Silk", note: "Three translucent waves at different depths and speeds.", render: () => <Silk /> },
  { title: "Morph", note: "One ribbon whose outline slowly changes shape.", render: () => <Morph /> },
  { title: "Strands", note: "Thin streams of light flowing in parallel.", render: () => <Strands /> },
  { title: "Curtains", note: "Soft strips hanging from the top and swaying, like aurora.", render: () => <Curtains /> },
  { title: "Sweep", note: "A wide diagonal band of light crossing slowly.", render: () => <Sweep /> },
  { title: "Twist", note: "A ribbon turning over on itself as it travels.", render: () => <Twist /> },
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
      description="Ambient light on its own. All are slow, low-contrast and stay still under reduced motion. The full-page mockups above put them behind the widgets."
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {BACKLIGHTS.map((b) => (
          <Preview key={b.title} title={b.title} note={b.note}>
            {b.render()}
          </Preview>
        ))}
      </div>
    </VariantGroup>
  );
}
