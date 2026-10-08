"use client";

import { motion, useReducedMotion } from "motion/react";
import { type ItemType } from "@/lib/domain";
import { kindTint } from "./sketch-fields";

const LOOP = { repeat: Infinity, ease: "easeInOut" } as const;

type InstrumentProps = { kind: ItemType };

// One tiny moving picture per kind, each describing how that kind behaves over time.
function Drain({ kind }: InstrumentProps) {
  const still = useReducedMotion();
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full" style={{ backgroundColor: kindTint(kind, 15) }}>
      <motion.div
        className="h-full origin-left rounded-full"
        style={{ backgroundColor: `var(--type-${kind})` }}
        animate={{ scaleX: still ? 0.6 : [1, 0.2, 0.2, 1] }}
        transition={{ ...LOOP, duration: 5, times: [0, 0.7, 0.88, 1] }}
      />
    </div>
  );
}

function Sweep({ kind }: InstrumentProps) {
  const still = useReducedMotion();
  return (
    <div className="relative h-6 w-full overflow-hidden">
      <div className="absolute inset-x-0 top-1/2 h-px" style={{ backgroundColor: kindTint(kind, 40) }} />
      {[10, 30, 50, 70, 90].map((left) => (
        <span key={left} className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 rounded-full" style={{ left: `${left}%`, backgroundColor: kindTint(kind, 60) }} />
      ))}
      {!still && (
        <motion.span
          className="absolute top-0 h-full w-1/5"
          style={{ backgroundImage: `linear-gradient(90deg, transparent, ${kindTint(kind, 55)}, transparent)` }}
          animate={{ x: ["-100%", "500%"] }}
          transition={{ repeat: Infinity, ease: "linear", duration: 3 }}
        />
      )}
    </div>
  );
}

// Each charge lands in turn along the line, then it starts over: a renewal rhythm.
function Pulse({ kind }: InstrumentProps) {
  const still = useReducedMotion();
  return (
    <div className="relative flex h-6 w-full items-center justify-between px-1">
      <div className="absolute inset-x-0 top-1/2 h-px" style={{ backgroundColor: kindTint(kind, 25) }} />
      {Array.from({ length: 6 }, (_, i) => (
        <motion.span
          key={i}
          className="relative h-3 w-0.5 rounded-full"
          style={{ backgroundColor: `var(--type-${kind})` }}
          animate={still ? { opacity: 0.7 } : { scaleY: [1, 1.9, 1, 1], opacity: [0.35, 1, 0.5, 0.35] }}
          transition={{ repeat: Infinity, ease: "easeInOut", duration: 3.2, times: [0, 0.1, 0.3, 1], delay: i * 0.35 }}
        />
      ))}
    </div>
  );
}

function Wear({ kind }: InstrumentProps) {
  const still = useReducedMotion();
  return (
    <div className="flex h-2.5 w-full gap-1">
      {Array.from({ length: 8 }, (_, i) => (
        <motion.span
          key={i}
          className="h-full flex-1 rounded-sm"
          style={{ backgroundColor: `var(--type-${kind})` }}
          animate={{ opacity: still ? (i < 5 ? 1 : 0.25) : [1, 1, 0.2, 0.2, 1] }}
          transition={{ repeat: Infinity, ease: "linear", duration: 6, times: [0, (i + 1) / 10, (i + 1) / 10 + 0.08, 0.92, 1] }}
        />
      ))}
    </div>
  );
}

function Deadline({ kind }: InstrumentProps) {
  const still = useReducedMotion();
  const color = `var(--type-${kind})`;
  return (
    <div className="relative h-6 w-full">
      <div className="absolute inset-x-0 top-1/2 h-px" style={{ backgroundColor: kindTint(kind, 25) }} />
      <motion.div
        className="absolute top-1/2 left-0 h-0.5 w-[88%] origin-left -translate-y-1/2 rounded-full"
        style={{ backgroundColor: color }}
        animate={{ scaleX: still ? 0.7 : [0, 1, 1, 0] }}
        transition={{ ...LOOP, duration: 4.5, times: [0, 0.65, 0.9, 1] }}
      />
      <motion.span
        className="absolute top-0 right-[12%] h-full w-0.5 rounded-full"
        style={{ backgroundColor: color }}
        animate={{ opacity: still ? 0.8 : [0.35, 0.35, 1, 0.35] }}
        transition={{ ...LOOP, duration: 4.5, times: [0, 0.6, 0.7, 1] }}
      />
    </div>
  );
}

export function KindInstrument({ kind }: InstrumentProps) {
  switch (kind) {
    case "consumable":
      return <Drain kind={kind} />;
    case "subscription":
      return <Sweep kind={kind} />;
    case "durable":
      return <Wear kind={kind} />;
    case "obligation":
      return <Deadline kind={kind} />;
  }
}

// Same instruments, with the renewal rhythm replacing the sweeping light.
export function KindInstrumentV2({ kind }: InstrumentProps) {
  return kind === "subscription" ? <Pulse kind={kind} /> : <KindInstrument kind={kind} />;
}
