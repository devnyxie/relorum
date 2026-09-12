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

// "Eco v2" — pure CSS/JS, no WebGL, no captured media. Same rendering
// technique as gradient-mesh-bg.tsx's static positions: one composited
// background-image, three radial-gradient layers, whose implicit radius
// scales with the whole (oversized) wrapper - not three separate
// fixed-size divs, which render visibly smaller/patchier at the same
// nominal "size" (that was the very first bug here).
//
// Each blob orbits its own center in a full circle (not a small wobble) -
// own radius, own duration, own direction and starting angle, so the three
// are never in sync and the composition keeps changing character, not just
// nudging in place. `ease: "linear"` + looping the raw angle 0->360
// repeatedly is what makes the loop seamless (cos/sin are periodic, so the
// reset back to 0 is invisible) - unlike a captured video, this loop never
// has a visible jump.
//
// Colors are high-chroma, not just high-lightness - a lighter/pastel tint
// still reads as washed once blurred and layered under a vignette; these
// are close to pure, fully-saturated primaries.
//
// Centers/radii stay inside roughly the 20-80% band: the wrapper this
// renders into is expanded 25% past each edge (-inset-x-1/4/-inset-y-1/4,
// for the blur to bleed into), so only about the 17-83% range of these
// coordinates is actually inside the visible viewport - straying outside
// that swings a color below the fold, fading in and out as it crosses the
// edge instead of staying visible through the whole rotation.
const BLUE = "#2f7dff";
const PINK = "#ff3d94";
const ORANGE = "#ff8a1f";

// Orange sits above the blue/pink blend (their overlap is what reads as
// purple) - not below it, which is where it landed by default before.
//
// The real Gradient theme's color reaches the entire page, not just the
// hero card - this container stretches tall via flex-1 (same as
// hero-gradient.tsx), and a cluster of blobs sitting in the upper-middle
// (roughly cy 25-58 in the first pass) left the container's lower reaches
// black well before the bottom. These are spread across a much wider
// vertical range (cy ~18 to ~74) with bigger falloff ("size") so color
// actually carries the full stretched height instead of stopping partway.
const BLOBS = [
  { color: ORANGE, size: 56, cx: 50, cy: 18, rx: 16, ry: 12, duration: 20, startAngle: 250, ccw: false },
  { color: BLUE, size: 62, cx: 32, cy: 48, rx: 20, ry: 18, duration: 26, startAngle: 0, ccw: false },
  { color: PINK, size: 58, cx: 68, cy: 74, rx: 18, ry: 10, duration: 34, startAngle: 140, ccw: true },
];

export function GradientMeshBgAnimatedV2() {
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
