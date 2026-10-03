"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { HeroOriginal } from "./hero-original";
import { HeroStarfield } from "./hero-starfield";
import { HeroGradient } from "./hero-gradient";
import { HeroGridBento } from "./hero-grid-bento";
import { HeroGradientLight } from "./hero-gradient-light";
import { HeroGradientEco } from "./hero-gradient-eco";
import { HeroGradientEcoV2 } from "./hero-gradient-eco-v2";
import { HeroGradientV3 } from "./hero-gradient-v3";

type Variant =
  | "original"
  | "starfield"
  | "gradient"
  | "grid"
  | "gradient-light"
  | "gradient-eco"
  | "gradient-eco-v2"
  | "gradient-v3";
const STORAGE_KEY = "relorum-hero-variant";
const POSITION_STORAGE_KEY = "relorum-hero-gradient-position";
// The switcher UI itself, and any persisted/experimental variant it can
// reach, is a dev-only comparison tool — production always renders
// HeroOriginal, the pre-redesign hero, with no way to override it.
const SWITCHER_ENABLED = process.env.NODE_ENV !== "production";
const VARIANTS: { key: Variant; label: string }[] = [
  { key: "original", label: "Original" },
  { key: "starfield", label: "Starfield" },
  { key: "gradient", label: "Gradient" },
  { key: "grid", label: "Grid" },
  { key: "gradient-eco", label: "Gradient Eco" },
  { key: "gradient-eco-v2", label: "Eco v2" },
  { key: "gradient-v3", label: "Gradient v3" },
];
const LIGHT_POSITIONS = Array.from({ length: 10 }, (_, i) => i + 1);

export function HeroSwitcher() {
  // Always starts at "original" for SSR and the first client paint — a
  // persisted choice is read only after mount, same hydration-safe pattern
  // already used for prefers-reduced-motion gating in this codebase. That
  // means a returning dev who picked another variant sees one brief frame
  // of the original before it swaps in; acceptable for a dev-only
  // comparison tool.
  const [variant, setVariant] = useState<Variant>("original");
  const [gradientPosition, setGradientPosition] = useState(1);

  useEffect(() => {
    if (!SWITCHER_ENABLED) return;
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (
        stored === "original" ||
        stored === "starfield" ||
        stored === "gradient" ||
        stored === "grid" ||
        stored === "gradient-light" ||
        stored === "gradient-eco" ||
        stored === "gradient-eco-v2" ||
        stored === "gradient-v3"
      ) {
        setVariant(stored);
      }
      const storedPosition = Number(window.localStorage.getItem(POSITION_STORAGE_KEY));
      if (storedPosition >= 1 && storedPosition <= 10) {
        setGradientPosition(storedPosition);
      }
    } catch {
      // localStorage can throw in private browsing - fall back to defaults.
    }
  }, []);

  function choose(next: Variant) {
    setVariant(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Non-fatal - the choice just won't persist across reloads.
    }
  }

  function chooseLightPosition(n: number) {
    setVariant("gradient-light");
    setGradientPosition(n);
    try {
      window.localStorage.setItem(STORAGE_KEY, "gradient-light");
      window.localStorage.setItem(POSITION_STORAGE_KEY, String(n));
    } catch {
      // Non-fatal - the choice just won't persist across reloads.
    }
  }

  return (
    <>
      {variant === "original" && <HeroOriginal />}
      {variant === "starfield" && <HeroStarfield />}
      {variant === "gradient" && <HeroGradient />}
      {variant === "grid" && <HeroGridBento />}
      {variant === "gradient-light" && <HeroGradientLight position={gradientPosition} />}
      {variant === "gradient-eco" && <HeroGradientEco />}
      {variant === "gradient-eco-v2" && <HeroGradientEcoV2 />}
      {variant === "gradient-v3" && <HeroGradientV3 />}

      {SWITCHER_ENABLED && (
        <div className="fixed inset-x-0 bottom-6 z-50 flex flex-col items-center gap-2 px-4">
          <div className="flex items-center gap-1 rounded-full border border-border bg-card/90 p-1 shadow-[var(--shadow-elevated)] backdrop-blur">
            {VARIANTS.map((v) => (
              <button
                key={v.key}
                type="button"
                aria-pressed={variant === v.key}
                onClick={() => choose(v.key)}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors",
                  variant === v.key
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {v.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-full border border-border bg-card/90 p-1 shadow-[var(--shadow-elevated)] backdrop-blur">
            {LIGHT_POSITIONS.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={variant === "gradient-light" && gradientPosition === n}
                onClick={() => chooseLightPosition(n)}
                className={cn(
                  "size-6 rounded-full text-caption2 font-medium tabular-nums transition-colors",
                  variant === "gradient-light" && gradientPosition === n
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
