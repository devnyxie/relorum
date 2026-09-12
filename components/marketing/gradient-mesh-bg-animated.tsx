"use client";

import { useEffect } from "react";
import {
  animate,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";

// Same rendering technique as gradient-mesh-bg.tsx's static positions - one
// radial-gradient-per-blob layered on a single full-size element, whose
// implicit radius scales with the whole (oversized) wrapper - not three
// separate fixed-size divs, which render visibly smaller/patchier at the
// same nominal "size". Only the coordinates are animated (via motion values
// fed into a live background-image template), so this reuses the exact
// same visual density already confirmed to look right.
//
// Each blob orbits its own center in a full circle (not a small wobble back
// and forth) - own radius, own duration, own direction and starting angle,
// so the three are never in sync and the composition's overall color
// character keeps changing, not just nudging in place. `ease: "linear"` +
// looping the raw angle 0->360 repeatedly is what makes the loop seamless
// (cos/sin are periodic, so the reset back to 0 is invisible).
//
// Centers/radii are chosen so every orbit stays inside roughly the 20-80%
// band: the wrapper this renders into is expanded 25% past each edge
// (-inset-x-1/4/-inset-y-1/4, for the blur to bleed into), so only about
// the 17-83% range of these coordinates is actually inside the visible
// viewport - a circle that strayed outside 20-80% would swing the same way
// the old static orange position did (see below), fading in and out as it
// crosses the edge instead of staying visible through the whole rotation.
// Deepened/desaturated from the brand's raw accent hexes (#3b82f6/#ec4899)
// toward an "evening sky" register - a vivid blue and a vivid pink mixing
// in the overlap zones reads as a bright, almost neon violet; two already
// -muted, deepened tones mixing there reads as a quiet plum instead, which
// is what "purple as a shade of it" actually needs - purple emerging from
// the blend, not standing on its own as a fully-saturated third color.
const BLUE = "#3a4a85";
const PINK = "#8a4a6e";
const ORANGE = "#c97a3a";

const BLOBS = [
  { color: BLUE, size: 46, cx: 38, cy: 38, rx: 20, ry: 20, duration: 26, startAngle: 0, ccw: false },
  { color: PINK, size: 44, cx: 62, cy: 60, rx: 20, ry: 20, duration: 34, startAngle: 140, ccw: true },
  { color: ORANGE, size: 42, cx: 50, cy: 58, rx: 18, ry: 18, duration: 20, startAngle: 250, ccw: false },
];

export function GradientMeshBgAnimated() {
  const prefersReducedMotion = useReducedMotion();

  const angle0 = useMotionValue(BLOBS[0].startAngle);
  const angle1 = useMotionValue(BLOBS[1].startAngle);
  const angle2 = useMotionValue(BLOBS[2].startAngle);
  const angles = [angle0, angle1, angle2] as const;

  useEffect(() => {
    if (prefersReducedMotion) return;
    const controls = BLOBS.map((blob, i) => {
      const delta = blob.ccw ? -360 : 360;
      return animate(angles[i], blob.startAngle + delta, {
        duration: blob.duration,
        repeat: Infinity,
        ease: "linear",
      });
    });
    return () => controls.forEach((c) => c.stop());
    // angles/BLOBS are stable references - intentionally not deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefersReducedMotion]);

  // Hooks can't be called inside .map() (rules of hooks), so each blob's
  // x/y transform is spelled out individually rather than derived in a
  // loop - BLOBS itself stays the single source of truth for the numbers.
  const x0 = useTransform(angle0, (a) => BLOBS[0].cx + BLOBS[0].rx * Math.cos((a * Math.PI) / 180));
  const y0 = useTransform(angle0, (a) => BLOBS[0].cy + BLOBS[0].ry * Math.sin((a * Math.PI) / 180));
  const x1 = useTransform(angle1, (a) => BLOBS[1].cx + BLOBS[1].rx * Math.cos((a * Math.PI) / 180));
  const y1 = useTransform(angle1, (a) => BLOBS[1].cy + BLOBS[1].ry * Math.sin((a * Math.PI) / 180));
  const x2 = useTransform(angle2, (a) => BLOBS[2].cx + BLOBS[2].rx * Math.cos((a * Math.PI) / 180));
  const y2 = useTransform(angle2, (a) => BLOBS[2].cy + BLOBS[2].ry * Math.sin((a * Math.PI) / 180));

  const backgroundImage = useMotionTemplate`radial-gradient(circle at ${x0}% ${y0}%, ${BLOBS[0].color} 0%, transparent ${BLOBS[0].size}%), radial-gradient(circle at ${x1}% ${y1}%, ${BLOBS[1].color} 0%, transparent ${BLOBS[1].size}%), radial-gradient(circle at ${x2}% ${y2}%, ${BLOBS[2].color} 0%, transparent ${BLOBS[2].size}%)`;

  return <motion.div className="absolute inset-0" style={{ backgroundImage }} />;
}
