"use client";

import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { BACKLIGHTS as CALM_BACKLIGHTS, STILL_GLOW_TITLE } from "./backlight-variants";
import { SKY_BACKLIGHTS } from "./sky-backlight-variants";
import { WILD_BACKLIGHTS } from "./wild-backlight-variants";
import { VariantGroup } from "./variant-group";

const BACKLIGHTS = [...CALM_BACKLIGHTS, ...WILD_BACKLIGHTS, ...SKY_BACKLIGHTS];

export const GREEN = "var(--type-consumable)";
export const INDIGO = "var(--type-subscription)";

// What a page mockup needs to know to draw its cards.
export interface LightContext {
  backlit: boolean;
}

// A card of the page: glass over a page light, solid otherwise.
export function LitCard({ ctx, children }: { ctx: LightContext; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl ring-1 ring-foreground/10",
        ctx.backlit ? "bg-card/60 backdrop-blur-xl" : "bg-card",
      )}
    >
      {children}
    </div>
  );
}

export function IconChip({ icon: Icon, color }: { icon: LucideIcon; color: string }) {
  return (
    <span
      className="flex size-6 shrink-0 items-center justify-center rounded-md"
      style={{ color, backgroundColor: `color-mix(in oklab, ${color} 12%, var(--card))` }}
    >
      <Icon className="size-3.5" />
    </span>
  );
}

function Chips({ items, value, onChange }: { items: readonly string[]; value: number; onChange: (i: number) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((label, i) => (
        <button
          key={label}
          type="button"
          onClick={() => onChange(i)}
          aria-pressed={i === value}
          className={cn(
            "rounded-full border px-3 py-1 text-caption transition-colors",
            i === value ? "border-accent bg-accent text-accent-foreground" : "border-border text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const NONE = "None";
const OPTIONS = [NONE, ...BACKLIGHTS.map((b) => b.title)];

// Picks a page light (or none) and draws the page mockup from the render prop
// on top of it.
export function LightPlayground({
  title,
  description,
  height,
  children,
}: {
  title: string;
  description: string;
  height: number;
  children: (ctx: LightContext) => React.ReactNode;
}) {
  const [option, setOption] = useState(OPTIONS.indexOf(STILL_GLOW_TITLE));
  const light = option === 0 ? null : BACKLIGHTS[option - 1];

  return (
    <VariantGroup title={title} description={description}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-caption text-muted-foreground">Page light</span>
          <Chips items={OPTIONS} value={option} onChange={setOption} />
        </div>
        <div className="relative isolate overflow-hidden rounded-xl border border-border bg-background" style={{ height }}>
          {light && (
            <div className="absolute inset-x-0 top-0 h-[460px] [mask-image:linear-gradient(to_bottom,black_55%,transparent)]">
              {light.render()}
            </div>
          )}
          <div className="relative flex h-full flex-col">{children({ backlit: Boolean(light) })}</div>
        </div>
      </div>
    </VariantGroup>
  );
}
