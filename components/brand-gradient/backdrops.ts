const BRAND_COLORS = ["#3b82f6", "#ec4899", "#f97316"];

export interface MeshParams {
  colors: string[];
  distortion: number;
  swirl: number;
  speed: number;
  // Which moment of the animation a still mesh freezes on.
  frame?: number;
  rotation?: number;
}

export type Backdrop = { label: string; colors: string[] } & ({ kind: "dawn" } | { kind: "mesh"; mesh: MeshParams });

const brandMesh = (label: string, params: Omit<MeshParams, "colors">): Backdrop => ({
  label,
  kind: "mesh",
  colors: BRAND_COLORS,
  mesh: { colors: BRAND_COLORS, ...params },
});

// The four presets shipped by Paper Shaders, copied so this file stays free of the library.
const paperMesh = (label: string, params: MeshParams): Backdrop => ({
  label: `Paper ${label}`,
  kind: "mesh",
  colors: params.colors,
  mesh: params,
});

const BACKDROP_LIST = {
  dawn: { label: "Dawn", kind: "dawn", colors: BRAND_COLORS },
  calm: brandMesh("Calm", { distortion: 0.6, swirl: 0.1, speed: 0.25 }),
  flow: brandMesh("Flow", { distortion: 0.9, swirl: 0.35, speed: 0.5 }),
  swirl: brandMesh("Swirl", { distortion: 1, swirl: 0.9, speed: 0.4 }),
  still: brandMesh("Still", { distortion: 0.8, swirl: 0.3, speed: 0, frame: 4000 }),
  "paper-default": paperMesh("Default", {
    colors: ["#e0eaff", "#241d9a", "#f75092", "#9f50d3"],
    distortion: 0.8,
    swirl: 0.1,
    speed: 1,
  }),
  "paper-ink": paperMesh("Ink", { colors: ["#ffffff", "#000000"], distortion: 1, swirl: 0.2, speed: 1, rotation: 90 }),
  "paper-purple": paperMesh("Purple", { colors: ["#aaa7d7", "#3c2b8e"], distortion: 1, swirl: 1, speed: 0.6 }),
  "paper-beach": paperMesh("Beach", {
    colors: ["#bcecf6", "#00aaff", "#00f7ff", "#ffd447"],
    distortion: 0.8,
    swirl: 0.35,
    speed: 0.1,
  }),
} satisfies Record<string, Backdrop>;

export type BackdropKey = keyof typeof BACKDROP_LIST;

export const BACKDROPS: Record<BackdropKey, Backdrop> = BACKDROP_LIST;

export const DEFAULT_BACKDROP: BackdropKey = "calm";

export function isBackdropKey(value: unknown): value is BackdropKey {
  return typeof value === "string" && value in BACKDROPS;
}

export function backdropKeys(kind?: Backdrop["kind"]) {
  return (Object.keys(BACKDROPS) as BackdropKey[]).filter((key) => !kind || BACKDROPS[key].kind === kind);
}

// Painted under the live canvas so there is color before WebGL is ready, and
// the canvas fades in over it instead of popping onto a blank surface.
export function fallbackBackground(key: BackdropKey) {
  const [c1, c2 = c1, c3 = c2] = BACKDROPS[key].colors;
  return `radial-gradient(70% 60% at 20% 15%, ${c1} 0%, transparent 70%), radial-gradient(60% 55% at 85% 45%, ${c2} 0%, transparent 70%), radial-gradient(70% 60% at 40% 95%, ${c3} 0%, transparent 70%), #10101a`;
}
