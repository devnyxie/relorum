"use client";

import { useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { ShaderGradient } from "shadergradient";

// shadergradient's own <ShaderGradientCanvas> wrapper only accepts
// {children, style, pixelDensity, fov} (verified against the installed
// package's actual source in node_modules, not just its - incomplete -
// .d.ts) and hardcodes gl.preserveDrawingBuffer: true internally - a
// setting that exists to support their screenshot/GIF export feature, not
// needed for rendering. It exposes no way to set powerPreference or to
// pause/lazy-mount based on visibility. This re-implements that same thin
// Canvas wrapper directly against @react-three/fiber so those levers are
// real:
//   - gl.powerPreference: "low-power" hints the browser at the
//     integrated/efficiency GPU instead of the discrete/performance one.
//   - gl.preserveDrawingBuffer left at its WebGL-spec default (false) -
//     nothing here ever reads the canvas back out, so there's no reason to
//     pay the buffer-retention cost every frame.
//   - The canvas doesn't even mount until it first scrolls into view, and
//     frameloop pauses ("never") whenever it's off-screen after that -
//     rendering only happens while a visitor can actually see it.
const THRESHOLD = 0.01;
const ROOT_MARGIN = "200px";

function patchShaderChunkCompat() {
  // Same one-time compat shim shadergradient's own Canvas wrapper applies
  // before rendering (see chunk-P4CXI5MQ.mjs in the installed package) -
  // required for their gradient material to render correctly, not
  // optional. These are legacy ShaderChunk keys from an older three.js API
  // surface that @types/three@0.169 no longer declares, even though the
  // runtime object still accepts them - cast, not deleted, to keep exact
  // parity with the vendor's own proven-working patch.
  const chunk = THREE.ShaderChunk as unknown as Record<string, string>;
  chunk.uv2_pars_vertex = "";
  chunk.uv2_vertex = "";
  chunk.uv2_pars_fragment = "";
  chunk.encodings_fragment = "";
}

export function ShaderGradientBgV3({ animate }: { animate: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hasEnteredView, setHasEnteredView] = useState(false);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
        if (entry.isIntersecting) setHasEnteredView(true);
      },
      { threshold: THRESHOLD, rootMargin: ROOT_MARGIN },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (hasEnteredView) patchShaderChunkCompat();
  }, [hasEnteredView]);

  return (
    <div ref={containerRef} style={{ position: "absolute", inset: 0 }}>
      {hasEnteredView && (
        <Canvas
          style={{ position: "absolute", inset: 0 }}
          resize={{ offsetSize: true }}
          dpr={1}
          camera={{ fov: 40 }}
          linear
          flat
          // "never" fully pauses rendering (including the one frame
          // needed to paint anything) - correct while off-screen, but
          // wrong for the reduced-motion+in-view case, which needs a
          // single real render to show the frozen gradient rather than a
          // blank canvas. "demand" renders once and then goes idle -
          // static, but not blank, and still costs nothing per frame.
          frameloop={!inView ? "never" : animate ? "always" : "demand"}
          gl={{ powerPreference: "low-power", preserveDrawingBuffer: false }}
        >
          <ShaderGradient
            control="props"
            type="waterPlane"
            animate={animate ? "on" : "off"}
            color1="#3b82f6"
            color2="#ec4899"
            color3="#f97316"
            uSpeed={0.15}
            uStrength={3.2}
            uDensity={1.3}
            uFrequency={5.5}
            uAmplitude={1.8}
            positionY={-0.4}
            rotationX={0}
            rotationY={0}
            rotationZ={40}
            cAzimuthAngle={180}
            cPolarAngle={80}
            cDistance={3.6}
            cameraZoom={1}
            lightType="env"
            envPreset="city"
            brightness={1.1}
            grain="off"
            reflection={0.1}
            toggleAxis={false}
            zoomOut={false}
          />
        </Canvas>
      )}
    </div>
  );
}
