"use client";

import { motion, useReducedMotion } from "motion/react";
import { breathe } from "./backlight-motion";
import { BacklightPreview, type BacklightVariant } from "./backlight-preview";
import { VariantGroup } from "./variant-group";

// Horizon bands: three blurred ellipses rising from below the edge, lightest on top.
function HorizonBands({ colors }: { colors: [string, string, string] }) {
  const reduce = useReducedMotion();
  const heights = ["h-full", "h-3/5", "h-2/5"];
  const opacities = [0.3, 0.45, 0.55];
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      {colors.map((color, i) => (
        <motion.div
          key={i}
          className={`absolute inset-x-[-20%] bottom-[-35%] rounded-[50%] blur-3xl ${heights[i]}`}
          style={{ background: color, opacity: opacities[i] }}
          animate={
            reduce
              ? undefined
              : { y: [0, -12 - i * 6], opacity: [opacities[i], opacities[i] * 1.3] }
          }
          transition={breathe(9 + i * 3, i)}
        />
      ))}
    </div>
  );
}

const STARS = Array.from({ length: 18 }, (_, i) => ({
  x: (i * 53 + 9) % 100,
  y: (i * 29 + 3) % 55,
  s: 3 + (i % 4),
  delay: -((i * 5) % 7),
}));

// Sky gradient: a full vertical gradient, horizon colour at the bottom, drifting slowly.
function SkyGradient({ stops, stars }: { stops: string; stars?: boolean }) {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      <motion.div
        className="absolute inset-0 opacity-50"
        style={{
          backgroundImage: `linear-gradient(to top, ${stops}, transparent)`,
          backgroundSize: "100% 140%",
        }}
        animate={
          reduce ? undefined : { backgroundPosition: ["0% 0%", "0% 100%"] }
        }
        transition={breathe(18)}
      />
      {stars &&
        STARS.map((st, i) => (
          <motion.span
            key={i}
            className="absolute size-px rounded-full bg-white"
            style={{ left: `${st.x}%`, top: `${st.y}%` }}
            initial={{ opacity: reduce ? 0.5 : 0.1 }}
            animate={reduce ? undefined : { opacity: [0.1, 0.8] }}
            transition={breathe(st.s, st.delay)}
          />
        ))}
    </div>
  );
}

export const SKY_BACKLIGHTS: BacklightVariant[] = [
  {
    title: "Dusk",
    note: "Violet, pink and amber bands breathing over a low horizon.",
    render: () => <HorizonBands colors={["#bf5af2", "#ff375f", "#ff9f0a"]} />,
  },
  {
    title: "Lagoon dusk",
    note: "The same bands in deep blue, cyan and mint.",
    render: () => <HorizonBands colors={["#5e5ce6", "#0a84ff", "#64d2ff"]} />,
  },
  {
    title: "Plum dusk",
    note: "Indigo, orchid and rose, no warm tones at all.",
    render: () => <HorizonBands colors={["#5e5ce6", "#bf5af2", "#ff375f"]} />,
  },
  {
    title: "Afterglow",
    note: "Indigo overhead burning down through violet and red to amber.",
    render: () => (
      <SkyGradient stops="#ff9f0a 0%, #ff375f 28%, #bf5af2 58%, #5e5ce6 80%" />
    ),
  },
  {
    title: "Blue hour",
    note: "A peach seam under deep blue, first stars out.",
    render: () => (
      <SkyGradient
        stars
        stops="#ff9f0a88 0%, #ff375f55 14%, #5e5ce688 40%, #0a84ff55 70%"
      />
    ),
  },
  {
    title: "Tropical sunset",
    note: "Hot yellow at the waterline rising through orange and magenta to purple.",
    render: () => (
      <SkyGradient stops="#ffd60a 0%, #ff9f0a 20%, #ff375f 50%, #bf5af2 80%" />
    ),
  },
  {
    title: "Mint dawn",
    note: "Pale yellow melting up through green and teal into clear blue.",
    render: () => (
      <SkyGradient stops="#ffd60a99 0%, #30d15888 30%, #64d2ff88 60%, #0a84ff66 85%" />
    ),
  },
  {
    title: "Rosé",
    note: "A soft pink horizon fading into indigo, no orange anywhere.",
    render: () => (
      <SkyGradient stops="#ff6482 0%, #ff375f88 25%, #bf5af288 55%, #5e5ce677 85%" />
    ),
  },
  {
    title: "Ember sky",
    note: "A low red-orange burn under a nearly black crimson sky.",
    render: () => (
      <SkyGradient stops="#ff9f0a 0%, #ff453a 22%, #ff375f66 50%, #5c0f1f55 80%" />
    ),
  },
];

export function SkyBacklightVariants() {
  return (
    <VariantGroup
      title="Sky backlights"
      description="Full-card dusk and sunset gradients in different colorings. Also selectable in the page mockups above."
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {SKY_BACKLIGHTS.map((b) => (
          <BacklightPreview key={b.title} title={b.title} note={b.note}>
            {b.render()}
          </BacklightPreview>
        ))}
      </div>
    </VariantGroup>
  );
}
