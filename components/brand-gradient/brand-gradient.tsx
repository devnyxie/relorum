"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { BACKDROPS, fallbackBackground, type BackdropKey } from "./backdrops";
import { useBackdrop } from "./use-backdrop";

// Each renderer is fetched only where it is actually shown.
const GradientCanvas = dynamic(() => import("./gradient-canvas").then((m) => m.GradientCanvas), {
  ssr: false,
  loading: () => null,
});
const MeshCanvas = dynamic(() => import("./mesh-canvas").then((m) => m.MeshCanvas), {
  ssr: false,
  loading: () => null,
});

// The live backdrop, filling its positioned parent. It stays invisible until
// its first real frame, then fades in over a CSS rendition of the same colors.
// `soft` is for surfaces that blur it anyway, so it renders at lower resolution.
// A surface can pin its own backdrop; otherwise it follows the shared choice.
export function BrandGradient({
  backdrop,
  soft = false,
  className,
}: {
  backdrop?: BackdropKey;
  soft?: boolean;
  className?: string;
}) {
  const shared = useBackdrop();
  const key = backdrop ?? shared;
  const reduceMotion = useReducedMotion();
  const animate = !reduceMotion;

  return (
    <div className={cn("absolute inset-0", className)} style={{ background: fallbackBackground(key) }}>
      <Renderer key={key} backdropKey={key} animate={animate} soft={soft} />
    </div>
  );
}

function Renderer({ backdropKey, animate, soft }: { backdropKey: BackdropKey; animate: boolean; soft: boolean }) {
  const backdrop = BACKDROPS[backdropKey];
  const [ready, setReady] = useState(false);

  // The mesh has no ready signal of its own; two frames is enough for it to draw.
  useEffect(() => {
    if (backdrop.kind !== "mesh") return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setReady(true)));
    return () => cancelAnimationFrame(id);
  }, [backdrop.kind]);

  return (
    <div className={cn("absolute inset-0 transition-opacity duration-700 ease-out", ready ? "opacity-100" : "opacity-0")}>
      {backdrop.kind === "dawn" ? (
        <GradientCanvas animate={animate} pixelDensity={soft ? 0.5 : 1} onReady={() => setReady(true)} />
      ) : (
        <MeshCanvas mesh={backdrop.mesh} animate={animate} soft={soft} />
      )}
    </div>
  );
}
