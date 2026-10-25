"use client";

import { cn } from "@/lib/utils";
import { BACKDROPS, backdropKeys, type Backdrop } from "./backdrops";
import { BACKDROP_SWITCHER_ENABLED, setBackdrop, useBackdrop } from "./use-backdrop";

// Development-only row for comparing backdrops; renders nothing in production.
export function BackdropSwitcher({ kind, className }: { kind?: Backdrop["kind"]; className?: string }) {
  const current = useBackdrop();
  if (!BACKDROP_SWITCHER_ENABLED) return null;

  return (
    <div
      className={cn(
        "flex items-center gap-1 overflow-x-auto rounded-full border border-border-strong bg-popover/90 p-1 shadow-[var(--shadow-elevated)] backdrop-blur",
        className,
      )}
    >
      {backdropKeys(kind).map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={current === key}
          onClick={() => setBackdrop(key)}
          className={cn(
            "shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
            current === key ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {BACKDROPS[key].label}
        </button>
      ))}
    </div>
  );
}
