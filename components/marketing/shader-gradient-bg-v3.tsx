"use client";

import { useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { ShaderGradient } from "shadergradient";

const THRESHOLD = 0.01;
const ROOT_MARGIN = "200px";

function patchShaderChunkCompat() {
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
