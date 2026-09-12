"use client";

import { ShaderGradient, ShaderGradientCanvas } from "shadergradient";

// Loaded only via next/dynamic(..., { ssr: false }) from hero-gradient.tsx,
// so the three.js/@react-three/fiber bundle is never fetched by visitors on
// the starfield or grid variants. Colors are the app's own accent palette
// (primary blue, obligation pink, durable orange) — the "colorful gradient"
// choice is grounded in the product's real type-color system, not arbitrary
// decoration.
export function ShaderGradientBg({ animate }: { animate: boolean }) {
  return (
    <ShaderGradientCanvas
      style={{ position: "absolute", inset: 0 }}
      pixelDensity={1}
      fov={40}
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
    </ShaderGradientCanvas>
  );
}
