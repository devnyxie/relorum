"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { BackdropSwitcher } from "@/components/brand-gradient/backdrop-switcher";
import { BACKDROPS, DEFAULT_BACKDROP } from "@/components/brand-gradient/backdrops";
import { BACKDROP_SWITCHER_ENABLED, setBackdrop, useBackdrop } from "@/components/brand-gradient/use-backdrop";
import { HeroOriginal } from "./hero-original";
import { HeroStarfield } from "./hero-starfield";
import { HeroGradient } from "./hero-gradient";

type Variant = "original" | "starfield" | "gradient";
const STORAGE_KEY = "relorum-hero-variant";
// The switcher UI itself, and any persisted/experimental variant it can
// reach, is a dev-only comparison tool — production always renders the
// gradient hero on the default backdrop, with no way to override it.
const SWITCHER_ENABLED = process.env.NODE_ENV !== "production";

// "Gradient" and "Mesh" are two faces of one hero: the backdrop decides which.
type Pill = "original" | "starfield" | "gradient" | "mesh";
const PILLS: { key: Pill; label: string }[] = [
  { key: "original", label: "Original" },
  { key: "starfield", label: "Starfield" },
  { key: "gradient", label: "Gradient" },
  { key: "mesh", label: "Mesh" },
];

function isVariant(value: unknown): value is Variant {
  return value === "original" || value === "starfield" || value === "gradient";
}

export function HeroSwitcher() {
  // Starts at the production hero for SSR and the first client paint — a
  // persisted choice is read only after mount, the same hydration-safe
  // pattern used for prefers-reduced-motion gating in this codebase.
  const [variant, setVariant] = useState<Variant>("gradient");
  const backdrop = useBackdrop();

  useEffect(() => {
    if (!SWITCHER_ENABLED) return;
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (isVariant(stored)) setVariant(stored);
    } catch {
      // localStorage can throw in private browsing - fall back to the default.
    }
  }, []);

  const pill: Pill = variant === "gradient" ? (BACKDROPS[backdrop].kind === "mesh" ? "mesh" : "gradient") : variant;

  function choose(next: Pill) {
    const nextVariant: Variant = next === "mesh" ? "gradient" : next;
    setVariant(nextVariant);
    try {
      window.localStorage.setItem(STORAGE_KEY, nextVariant);
    } catch {
      // Non-fatal - the choice just won't persist across reloads.
    }
    if (next === "gradient") setBackdrop("dawn");
    if (next === "mesh" && BACKDROPS[backdrop].kind !== "mesh") setBackdrop(DEFAULT_BACKDROP);
  }

  return (
    <>
      {variant === "original" && <HeroOriginal />}
      {variant === "starfield" && <HeroStarfield />}
      {variant === "gradient" && <HeroGradient />}

      {SWITCHER_ENABLED && (
        <div className="fixed inset-x-0 bottom-6 z-50 flex flex-col items-center gap-2 px-4">
          {pill === "mesh" && BACKDROP_SWITCHER_ENABLED && <BackdropSwitcher kind="mesh" className="max-w-full" />}

          <div className="flex items-center gap-1 rounded-full border border-border bg-card/90 p-1 shadow-[var(--shadow-elevated)] backdrop-blur">
            {PILLS.map((p) => (
              <button
                key={p.key}
                type="button"
                aria-pressed={pill === p.key}
                onClick={() => choose(p.key)}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors",
                  pill === p.key ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
