"use client";

import { useRef } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { formatPrice } from "@/lib/domain";
import { VariantGroup } from "./variant-group";

const BLUE = "var(--accent)";
const GREEN = "var(--type-consumable)";
const INDIGO = "var(--type-subscription)";
const PINK = "var(--type-obligation)";

const drift = (seconds: number, delay = 0, repeatType: "mirror" | "loop" = "mirror") => ({
  duration: seconds,
  delay,
  repeat: Infinity,
  repeatType,
  ease: "easeInOut" as const,
});

// Every backdrop only moves transform/opacity, and stands still for reduced motion.
function useMove() {
  const reduce = useReducedMotion();
  return (frames: Record<string, number[]>, transition: ReturnType<typeof drift>) =>
    reduce ? undefined : { animate: frames, transition };
}

function Blob({ color, className, frames, seconds, delay = 0, blur = "blur-3xl", opacity = 0.35 }: {
  color: string;
  className: string;
  frames: Record<string, number[]>;
  seconds: number;
  delay?: number;
  blur?: string;
  opacity?: number;
}) {
  const move = useMove();
  return (
    <motion.div
      aria-hidden
      className={`absolute rounded-full ${blur} ${className}`}
      style={{ backgroundColor: color, opacity }}
      {...move(frames, drift(seconds, delay))}
    />
  );
}

// 1. Aurora: three soft blobs drifting slowly.
function Aurora() {
  return (
    <>
      <Blob color={BLUE} className="-left-10 -top-16 size-64" frames={{ x: [0, 60, 0], y: [0, 30, 0] }} seconds={14} />
      <Blob color={GREEN} className="right-0 top-10 size-52" frames={{ x: [0, -50, 0], y: [0, 40, 0] }} seconds={17} delay={2} opacity={0.22} />
      <Blob color={INDIGO} className="bottom-[-5rem] left-1/3 size-64" frames={{ x: [0, 40, -20], y: [0, -30, 0] }} seconds={20} delay={4} opacity={0.25} />
    </>
  );
}

// 2. Spotlight: one wide glow from the top edge that breathes.
function Spotlight() {
  const move = useMove();
  return (
    <motion.div
      aria-hidden
      className="absolute inset-x-0 top-0 h-3/4"
      style={{ background: `radial-gradient(60% 100% at 50% 0%, color-mix(in oklab, ${BLUE} 38%, transparent), transparent 70%)` }}
      {...move({ opacity: [0.55, 1, 0.55] }, drift(7))}
    />
  );
}

// 3. Conic sweep: a slowly rotating colour wheel, blurred and masked to the top.
function ConicSweep() {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden className="absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]">
      <motion.div
        className="absolute left-1/2 top-[-60%] size-[140%] -translate-x-1/2 rounded-full opacity-45 blur-3xl"
        style={{ background: `conic-gradient(from 0deg, ${BLUE}, ${GREEN}, ${INDIGO}, ${BLUE})` }}
        animate={reduce ? undefined : { rotate: 360 }}
        transition={{ duration: 48, repeat: Infinity, ease: "linear" }}
      />
    </div>
  );
}

// 4. Mesh: an oversized layered-gradient field that pans very slowly.
function Mesh() {
  const move = useMove();
  return (
    <motion.div
      aria-hidden
      className="absolute -inset-1/4"
      style={{
        background: [
          `radial-gradient(40% 40% at 20% 25%, color-mix(in oklab, ${BLUE} 40%, transparent), transparent)`,
          `radial-gradient(35% 35% at 80% 20%, color-mix(in oklab, ${PINK} 28%, transparent), transparent)`,
          `radial-gradient(40% 40% at 70% 80%, color-mix(in oklab, ${GREEN} 30%, transparent), transparent)`,
          `radial-gradient(35% 35% at 15% 85%, color-mix(in oklab, ${INDIGO} 32%, transparent), transparent)`,
        ].join(","),
      }}
      {...move({ x: [-30, 30], y: [20, -20], rotate: [-2, 2] }, drift(18))}
    />
  );
}

// 5. Orbs: small soft circles floating upward at different speeds.
function Orbs() {
  const move = useMove();
  const orbs = [
    { c: BLUE, x: "12%", s: 70, d: 9, o: 0.4 },
    { c: GREEN, x: "38%", s: 46, d: 12, o: 0.35 },
    { c: INDIGO, x: "62%", s: 90, d: 15, o: 0.28 },
    { c: BLUE, x: "84%", s: 54, d: 11, o: 0.35 },
  ];
  return (
    <>
      {orbs.map((o, i) => (
        <motion.div
          key={i}
          aria-hidden
          className="absolute bottom-[-2rem] rounded-full blur-2xl"
          style={{ left: o.x, width: o.s, height: o.s, backgroundColor: o.c, opacity: o.o }}
          {...move({ y: [0, -120, 0] }, drift(o.d, i))}
        />
      ))}
    </>
  );
}

// 6. Horizon: a glow band rising from the bottom edge.
function Horizon() {
  const move = useMove();
  return (
    <motion.div
      aria-hidden
      className="absolute inset-x-0 bottom-0 h-2/3"
      style={{ background: `radial-gradient(70% 100% at 50% 100%, color-mix(in oklab, ${GREEN} 38%, transparent), transparent 70%)` }}
      {...move({ opacity: [0.6, 1, 0.6], scaleY: [0.92, 1.05, 0.92] }, drift(8))}
    />
  );
}

// 7. Shapes: two big rounded rectangles turning slowly behind a blur.
function Shapes() {
  const move = useMove();
  return (
    <>
      <motion.div
        aria-hidden
        className="absolute -left-10 top-0 size-56 rounded-[3rem] opacity-30 blur-2xl"
        style={{ backgroundColor: BLUE }}
        {...move({ rotate: [-12, 18], x: [0, 30] }, drift(16))}
      />
      <motion.div
        aria-hidden
        className="absolute -bottom-12 right-4 size-48 rounded-[2.5rem] opacity-25 blur-2xl"
        style={{ backgroundColor: INDIGO }}
        {...move({ rotate: [20, -10], y: [0, -24] }, drift(19, 1))}
      />
    </>
  );
}

// 8. Dot grid under a slow roaming spotlight.
function DotGrid() {
  const move = useMove();
  return (
    <>
      <div
        aria-hidden
        className="absolute inset-0 opacity-35"
        style={{ backgroundImage: "radial-gradient(var(--foreground) 1px, transparent 1px)", backgroundSize: "18px 18px", maskImage: "radial-gradient(70% 70% at 50% 40%, black, transparent)" }}
      />
      <motion.div
        aria-hidden
        className="absolute left-0 top-0 size-60 rounded-full opacity-30 blur-3xl"
        style={{ backgroundColor: BLUE }}
        {...move({ x: [0, 260, 80, 0], y: [20, 60, 10, 20] }, drift(22, 0, "loop"))}
      />
    </>
  );
}

// 9. Ribbon: a blurred wave that glides sideways.
function Ribbon() {
  const move = useMove();
  return (
    <motion.svg
      aria-hidden
      viewBox="0 0 800 200"
      preserveAspectRatio="none"
      className="absolute -left-1/4 top-6 h-32 w-[150%] opacity-50 blur-xl"
      {...move({ x: [0, 120] }, drift(13))}
    >
      <defs>
        <linearGradient id="ribbon" x1="0" x2="1">
          <stop offset="0" stopColor={BLUE} />
          <stop offset="0.5" stopColor={GREEN} />
          <stop offset="1" stopColor={INDIGO} />
        </linearGradient>
      </defs>
      <path d="M0 110 C 120 30, 240 190, 400 100 S 680 30, 800 110 L800 150 C 680 80, 520 170, 400 140 S 120 80, 0 150 Z" fill="url(#ribbon)" />
    </motion.svg>
  );
}

// 10. Pointer glow: a soft light follows the cursor with spring lag (hover the preview).
function PointerGlow({ frame }: { frame: React.RefObject<HTMLDivElement | null> }) {
  const reduce = useReducedMotion();
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.3);
  const sx = useSpring(px, { stiffness: 60, damping: 20 });
  const sy = useSpring(py, { stiffness: 60, damping: 20 });
  const left = useTransform(sx, (v) => `${v * 100}%`);
  const top = useTransform(sy, (v) => `${v * 100}%`);
  return (
    <div
      aria-hidden
      className="absolute inset-0"
      onPointerMove={(e) => {
        if (reduce || !frame.current) return;
        const r = frame.current.getBoundingClientRect();
        px.set((e.clientX - r.left) / r.width);
        py.set((e.clientY - r.top) / r.height);
      }}
    >
      <motion.div className="absolute size-64 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-40 blur-3xl" style={{ left, top, backgroundColor: BLUE }} />
    </div>
  );
}

function Preview({ title, note, children }: { title: string; note: string; children: React.ReactNode | ((frame: React.RefObject<HTMLDivElement | null>) => React.ReactNode) }) {
  const frame = useRef<HTMLDivElement>(null);
  return (
    <div className="flex flex-col gap-2">
      <div>
        <h3 className="text-callout font-medium text-foreground">{title}</h3>
        <p className="text-caption text-muted-foreground">{note}</p>
      </div>
      <div ref={frame} className="relative isolate h-56 overflow-hidden rounded-xl border border-border bg-background">
        {typeof children === "function" ? children(frame) : children}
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

type Frame = React.RefObject<HTMLDivElement | null>;

export const BACKLIGHTS: { title: string; note: string; render: (frame: Frame) => React.ReactNode }[] = [
  { title: "1. Aurora", note: "Three soft blobs drifting.", render: () => <Aurora /> },
  { title: "2. Spotlight", note: "One wide glow from the top edge, breathing.", render: () => <Spotlight /> },
  { title: "3. Conic sweep", note: "A slow colour wheel fading downward.", render: () => <ConicSweep /> },
  { title: "4. Mesh", note: "Four gradient pools panning slowly.", render: () => <Mesh /> },
  { title: "5. Orbs", note: "Soft circles floating up at different speeds.", render: () => <Orbs /> },
  { title: "6. Horizon", note: "Green glow rising from the bottom edge.", render: () => <Horizon /> },
  { title: "7. Shapes", note: "Two rounded squares turning behind a blur.", render: () => <Shapes /> },
  { title: "8. Dot grid", note: "Faint dots with a roaming light.", render: () => <DotGrid /> },
  { title: "9. Ribbon", note: "A blurred wave gliding sideways.", render: () => <Ribbon /> },
  { title: "10. Pointer glow", note: "Light follows the cursor with spring lag.", render: (frame) => <PointerGlow frame={frame} /> },
];

export function BacklightVariants() {
  return (
    <VariantGroup
      title="Backlight styles, 10 versions"
      description="Ambient light on its own. All are slow, low-contrast and stay still under reduced motion. Hover the last one. The full-page mockup below puts them behind or inside the widgets."
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {BACKLIGHTS.map((b) => (
          <Preview key={b.title} title={b.title} note={b.note}>
            {b.render}
          </Preview>
        ))}
      </div>
    </VariantGroup>
  );
}
