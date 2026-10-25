"use client";

import { MeshGradient } from "@paper-design/shaders-react";
import type { MeshParams } from "./backdrops";

// Paper renders at max(device pixel ratio, minPixelRatio), so a soft render
// is capped by pixel count instead.
const SOFT_MAX_PIXELS = 600_000;
const SHARP_MAX_PIXELS = 1_500_000;

export function MeshCanvas({ mesh, animate, soft }: { mesh: MeshParams; animate: boolean; soft: boolean }) {
  return (
    <MeshGradient
      colors={mesh.colors}
      distortion={mesh.distortion}
      swirl={mesh.swirl}
      speed={animate ? mesh.speed : 0}
      frame={mesh.frame}
      rotation={mesh.rotation}
      minPixelRatio={1}
      maxPixelCount={soft ? SOFT_MAX_PIXELS : SHARP_MAX_PIXELS}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
    />
  );
}
