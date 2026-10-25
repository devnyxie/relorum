"use client";

import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useLoader, useThree, type RootState } from "@react-three/fiber";
import * as THREE from "three";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { ShaderGradient, type GradientT } from "@shadergradient/react";

const DAWN = {
  control: "props",
  type: "waterPlane",
  shader: "defaults",
  color1: "#3b82f6",
  color2: "#ec4899",
  color3: "#f97316",
  uSpeed: 0.15,
  uStrength: 3.2,
  uDensity: 1.3,
  uFrequency: 5.5,
  uAmplitude: 1.8,
  positionX: -1.4,
  positionY: -0.4,
  positionZ: 0,
  rotationX: 0,
  rotationY: 0,
  rotationZ: 40,
  cAzimuthAngle: 180,
  cPolarAngle: 80,
  cDistance: 3.6,
  cameraZoom: 1,
  // Ambient fill only: the library would fetch every environment map itself.
  lightType: "3d",
  brightness: 0.3,
  reflection: 0.3,
  grain: "off",
  toggleAxis: false,
  zoomOut: false,
  // The camera starts on its final angle instead of flying in on mount.
  enableTransition: false,
} satisfies GradientT;

// The gradient's shaders still include chunks three removed in r151+.
const shaderChunks = THREE.ShaderChunk as unknown as Record<string, string>;
for (const name of ["uv2_pars_vertex", "uv2_vertex", "uv2_pars_fragment", "encodings_fragment"]) {
  shaderChunks[name] = "";
}

type Frameloop = RootState["frameloop"];

// Loaded inside the canvas' Suspense boundary, so nothing renders until the
// light is in place - no dim first frame that later brightens.
function EnvironmentLight() {
  const map = useLoader(RGBELoader, "/gradient/hdr/dawn.hdr");
  const scene = useThree((state) => state.scene);
  useLayoutEffect(() => {
    map.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = map;
    return () => {
      scene.environment = null;
    };
  }, [scene, map]);
  return null;
}

// Compiles every shader off the main thread before the first frame, so the
// page never freezes on a synchronous compile, then reports the first frame
// actually drawn.
function RevealGate({
  frameloop,
  onCompiled,
  onFirstFrame,
}: {
  frameloop: Frameloop;
  onCompiled: () => void;
  onFirstFrame: () => void;
}) {
  const { gl, scene, camera, invalidate } = useThree();
  const drawn = useRef(false);

  useEffect(() => {
    let cancelled = false;
    gl.compileAsync(scene, camera)
      .catch(() => {})
      .then(() => !cancelled && onCompiled());
    return () => {
      cancelled = true;
    };
  }, [gl, scene, camera, onCompiled]);

  useEffect(() => invalidate(), [frameloop, invalidate]);

  useFrame(() => {
    if (drawn.current) return;
    drawn.current = true;
    onFirstFrame();
  });

  return null;
}

export function GradientCanvas({
  animate,
  pixelDensity,
  onReady,
}: {
  animate: boolean;
  pixelDensity: number;
  onReady: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [compiled, setCompiled] = useState(false);
  const [inView, setInView] = useState(true);

  // Paused off-screen rather than unmounted, so scrolling back never
  // recompiles or restarts it.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin: "200px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const frameloop: Frameloop = !compiled || !inView ? "never" : animate ? "always" : "demand";
  const markCompiled = useCallback(() => setCompiled(true), []);

  // Stable element: the library rebuilds its material on every render, so
  // frameloop changes must not re-render it.
  const gradient = useMemo(() => <ShaderGradient {...DAWN} animate={animate ? "on" : "off"} />, [animate]);

  return (
    <div ref={containerRef} className="absolute inset-0">
      <Canvas
        frameloop={frameloop}
        dpr={pixelDensity}
        camera={{ fov: 40 }}
        linear
        flat
        resize={{ offsetSize: true }}
        gl={{ powerPreference: "low-power" }}
        style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      >
        <Suspense fallback={null}>
          {gradient}
          <EnvironmentLight />
          <RevealGate frameloop={frameloop} onCompiled={markCompiled} onFirstFrame={onReady} />
        </Suspense>
      </Canvas>
    </div>
  );
}
