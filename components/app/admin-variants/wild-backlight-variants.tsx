"use client";

import { motion, useReducedMotion } from "motion/react";
import { formatPrice } from "@/lib/domain";
import { VariantGroup } from "./variant-group";

const PALETTE = ["#ff375f", "#ff9f0a", "#ffd60a", "#30d158", "#64d2ff", "#0a84ff", "#bf5af2"];
const SPECTRUM = `${PALETTE.join(",")},${PALETTE[0]}`;

const loop = (seconds: number, delay = 0, mirror = true) => ({
  duration: seconds,
  delay,
  repeat: Infinity,
  repeatType: mirror ? ("mirror" as const) : ("loop" as const),
  ease: mirror ? ("easeInOut" as const) : ("linear" as const),
});

// Prism: three counter-rotating spectrum wheels blended with screen.
function Prism() {
  const reduce = useReducedMotion();
  const wheels = [
    { s: 40, dir: 1, size: "180%", o: 0.32 },
    { s: 55, dir: -1, size: "150%", o: 0.26 },
    { s: 70, dir: 1, size: "220%", o: 0.2 },
  ];
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden [mask-image:radial-gradient(90%_100%_at_50%_0%,black,transparent)]">
      {wheels.map((w, i) => (
        <motion.div
          key={i}
          className="absolute left-1/2 top-0 aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full mix-blend-screen blur-3xl"
          style={{ width: w.size, opacity: w.o, background: `conic-gradient(from ${i * 40}deg, ${SPECTRUM})` }}
          animate={reduce ? undefined : { rotate: w.dir * 360 }}
          transition={loop(w.s, 0, false)}
        />
      ))}
    </div>
  );
}

// Holo foil: an iridescent sheet sliding and shifting hue, with a fine glitter over it.
function Foil() {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden className="absolute inset-0 [mask-image:linear-gradient(to_bottom,black_30%,transparent)]">
      <motion.div
        className="absolute inset-0"
        style={{
          backgroundImage: `linear-gradient(115deg, ${PALETTE.map((c) => `${c}55`).join(",")}, ${PALETTE[0]}55)`,
          backgroundSize: "300% 300%",
        }}
        animate={reduce ? undefined : { backgroundPosition: ["0% 50%", "100% 50%"], filter: ["hue-rotate(0deg)", "hue-rotate(50deg)"] }}
        transition={loop(12)}
      />
      <div
        className="absolute inset-0 opacity-25 mix-blend-overlay"
        style={{ backgroundImage: "radial-gradient(white 1px, transparent 1.2px)", backgroundSize: "22px 22px" }}
      />
    </div>
  );
}

// Holo foil v2: the same rainbow, but fainter, slower and fading out earlier.
function FoilSoft() {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden className="absolute inset-0 [mask-image:linear-gradient(to_bottom,black_15%,transparent_75%)]">
      <motion.div
        className="absolute inset-0 blur-sm"
        style={{
          backgroundImage: `linear-gradient(115deg, ${PALETTE.map((c) => `${c}30`).join(",")}, ${PALETTE[0]}30)`,
          backgroundSize: "300% 300%",
        }}
        animate={reduce ? undefined : { backgroundPosition: ["0% 50%", "100% 50%"], filter: ["hue-rotate(0deg)", "hue-rotate(25deg)"] }}
        transition={loop(26)}
      />
      <div
        className="absolute inset-0 opacity-10 mix-blend-overlay"
        style={{ backgroundImage: "radial-gradient(white 1px, transparent 1.2px)", backgroundSize: "26px 26px" }}
      />
    </div>
  );
}

// Holo foil v3: v2's recipe, but it opens on the moment you liked (orange and yellow
// sliding in) instead of the cold start, and only drifts between nearby positions.
const FOIL_START = 22;
const FOIL_END = 70;

function FoilCalm() {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden className="absolute inset-0 [mask-image:linear-gradient(to_bottom,black_15%,transparent_75%)]">
      <motion.div
        className="absolute inset-0 blur-sm"
        style={{
          backgroundImage: `linear-gradient(115deg, ${PALETTE.map((c) => `${c}30`).join(",")}, ${PALETTE[0]}30)`,
          backgroundSize: "300% 300%",
          backgroundPosition: `${FOIL_START}% 50%`,
          filter: "hue-rotate(8deg)",
        }}
        animate={
          reduce
            ? undefined
            : { backgroundPosition: [`${FOIL_START}% 50%`, `${FOIL_END}% 50%`], filter: ["hue-rotate(8deg)", "hue-rotate(28deg)"] }
        }
        transition={loop(26)}
      />
      <div
        className="absolute inset-0 opacity-10 mix-blend-overlay"
        style={{ backgroundImage: "radial-gradient(white 1px, transparent 1.2px)", backgroundSize: "26px 26px" }}
      />
    </div>
  );
}

// Northern lights: green curtains billowing under a sky of stars.
function Northern() {
  const reduce = useReducedMotion();
  const curtains = [
    { l: "-5%", w: "45%", h: "h-4/5", s: 9, c: ["#30d158", "#64d2ff"] },
    { l: "28%", w: "50%", h: "h-full", s: 12, c: ["#64d2ff", "#bf5af2"] },
    { l: "58%", w: "45%", h: "h-3/4", s: 10, c: ["#30d158", "#0a84ff"] },
  ];
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      <div
        className="absolute inset-0 opacity-60"
        style={{ backgroundImage: "radial-gradient(white 0.7px, transparent 1.1px)", backgroundSize: "47px 41px" }}
      />
      {curtains.map((c, i) => (
        <motion.svg
          key={i}
          viewBox="0 0 200 200"
          preserveAspectRatio="none"
          className={`absolute top-0 origin-top opacity-60 blur-xl ${c.h}`}
          style={{ left: c.l, width: c.w }}
          animate={reduce ? undefined : { skewX: [-14, 14], scaleY: [0.85, 1.1], opacity: [0.35, 0.75] }}
          transition={loop(c.s, i * 1.4)}
        >
          <defs>
            <linearGradient id={`aurora-${i}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="transparent" />
              <stop offset="0.35" stopColor={c.c[0]} />
              <stop offset="1" stopColor={c.c[1]} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M0 0 C 50 60 -20 120 40 200 L160 200 C 120 120 210 70 200 0 Z" fill={`url(#aurora-${i})`} />
        </motion.svg>
      ))}
    </div>
  );
}

export const WILD_BACKLIGHTS: { title: string; note: string; render: () => React.ReactNode }[] = [
  { title: "Prism", note: "Three counter-rotating spectrum wheels blended with screen.", render: () => <Prism /> },
  { title: "Holo foil", note: "An iridescent sheet sliding and shifting hue, with glitter.", render: () => <Foil /> },
  { title: "Holo foil v2", note: "The same rainbow, fainter and slower, fading out earlier.", render: () => <FoilSoft /> },
  { title: "Holo foil v3", note: "v2 that opens on the orange and yellow moment and drifts only between nearby positions.", render: () => <FoilCalm /> },
  { title: "Northern lights", note: "Green curtains billowing under a sky of stars.", render: () => <Northern /> },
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

export function WildBacklightVariants() {
  return (
    <VariantGroup
      title="Wild backlights"
      description="The keepers from the wild round, plus a subtler Holo foil. Also selectable in the page mockups above."
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {WILD_BACKLIGHTS.map((b) => (
          <Preview key={b.title} title={b.title} note={b.note}>
            {b.render()}
          </Preview>
        ))}
      </div>
    </VariantGroup>
  );
}
