"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { LucideIcon } from "lucide-react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { cn } from "@/lib/utils";
import { BACKLIGHTS, type Trend } from "./backlight-variants";
import { VariantGroup } from "./variant-group";

export type Placement = "behind" | "within" | "both";

export const BLUE = "var(--accent)";
export const GREEN = "var(--type-consumable)";
export const PINK = "var(--type-obligation)";
export const INDIGO = "var(--type-subscription)";

// What a page mockup needs to know to draw its cards.
export interface LightContext {
  behind: boolean;
  within: boolean;
  style: number;
  trend: Trend;
}

// Ways a single widget can carry its own light.
export const WIDGET_STYLES = [
  { title: "Corner glow", note: "A blurred blob in each card's corner, tinted per widget." },
  { title: "Tinted glass", note: "A soft colour wash and a top highlight, no motion." },
  { title: "Sheen", note: "A diagonal highlight sweeps across the card on hover." },
  { title: "Pointer light", note: "A soft light follows the cursor inside the card." },
  { title: "Level fill", note: "A tint rises from the bottom to show how full the figure is." },
  { title: "Icon halo", note: "Only a small icon chip glows, the card stays calm." },
  { title: "Rim light", note: "A fine gradient edge, bright at the top-left." },
  { title: "Number aura", note: "A blurred copy of the figure glows behind it." },
] as const;

function WidgetLight({ style, color, level }: { style: number; color: string; level: number }) {
  const reduce = useReducedMotion();
  if (style === 0) {
    return (
      <motion.span
        aria-hidden
        className="pointer-events-none absolute -right-8 -top-10 size-32 rounded-full blur-3xl"
        style={{ backgroundColor: color }}
        initial={{ opacity: 0.22 }}
        animate={reduce ? undefined : { opacity: [0.18, 0.34, 0.18] }}
        transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
      />
    );
  }
  if (style === 1) {
    return (
      <>
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-[inherit]"
          style={{ background: `linear-gradient(135deg, color-mix(in oklab, ${color} 16%, transparent), transparent 60%)` }}
        />
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-foreground/15" />
      </>
    );
  }
  if (style === 2) {
    return (
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 -translate-x-full bg-gradient-to-r from-transparent via-foreground/10 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-[420%] motion-reduce:hidden"
      />
    );
  }
  if (style === 3) {
    return (
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          background: `radial-gradient(180px circle at var(--mx, 50%) var(--my, 50%), color-mix(in oklab, ${color} 22%, transparent), transparent 70%)`,
        }}
      />
    );
  }
  if (style === 4) {
    return (
      <motion.span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 origin-bottom"
        style={{
          height: "100%",
          background: `linear-gradient(to top, color-mix(in oklab, ${color} 26%, transparent), transparent 85%)`,
        }}
        initial={{ scaleY: reduce ? level : 0 }}
        animate={{ scaleY: level }}
        transition={{ type: "spring", bounce: 0, duration: 1.4 }}
      />
    );
  }
  if (style === 6) {
    return (
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit]"
        style={{
          padding: 1,
          background: `linear-gradient(135deg, color-mix(in oklab, ${color} 70%, transparent), transparent 45%, transparent 70%, color-mix(in oklab, ${color} 25%, transparent))`,
          mask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
          maskComposite: "exclude",
          WebkitMask: "linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)",
        }}
      />
    );
  }
  return null;
}

// A card of the page: glass when the page light is behind, and carrying its own
// light when the widget style is on.
export function LitCard({
  ctx,
  color,
  level = 0.5,
  children,
}: {
  ctx: LightContext;
  color: string;
  level?: number;
  children: React.ReactNode;
}) {
  function track(e: React.PointerEvent<HTMLDivElement>) {
    if (ctx.style !== 3) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  }

  return (
    <div
      onPointerMove={track}
      className={cn(
        "group relative isolate overflow-hidden rounded-xl ring-1 ring-foreground/10",
        ctx.behind ? "bg-card/60 backdrop-blur-xl" : "bg-card",
      )}
    >
      {ctx.within && <WidgetLight style={ctx.style} color={color} level={level} />}
      <div className="relative">{children}</div>
    </div>
  );
}

// The "Icon halo" style: a small chip whose light bleeds out. A plain chip otherwise.
export function LitIcon({ ctx, icon: Icon, color }: { ctx: LightContext; icon: LucideIcon; color: string }) {
  const halo = ctx.within && ctx.style === 5;
  return (
    <span className="relative flex size-6 shrink-0 items-center justify-center rounded-md" style={{ color }}>
      {halo && <span aria-hidden className="absolute inset-0 rounded-md opacity-60 blur-md" style={{ backgroundColor: color }} />}
      <span
        aria-hidden
        className="absolute inset-0 rounded-md"
        style={{ backgroundColor: `color-mix(in oklab, ${color} ${halo ? 22 : 12}%, var(--card))` }}
      />
      <Icon className="relative size-3.5" />
    </span>
  );
}

// The "Number aura" style: a blurred copy of the figure behind it.
export function LitNumber({ ctx, color, children }: { ctx: LightContext; color: string; children: string }) {
  return (
    <span className="relative">
      {ctx.within && ctx.style === 7 && (
        <span aria-hidden className="absolute inset-0 select-none opacity-60 blur-md" style={{ color }}>
          {children}
        </span>
      )}
      <span className="relative">{children}</span>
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

// Picks placement, page light and widget light, then draws the page mockup
// from the render prop on top of them.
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
  const [placement, setPlacement] = useState<Placement>("behind");
  const [backdrop, setBackdrop] = useState(0);
  const [widgetStyle, setWidgetStyle] = useState(0);
  const [trend, setTrend] = useState<Trend>("less");
  const ctx: LightContext = {
    behind: placement !== "within",
    within: placement !== "behind",
    style: widgetStyle,
    trend,
  };

  return (
    <VariantGroup title={title} description={description}>
      <div className="flex flex-col gap-4">
        <div className="max-w-md">
          <SegmentedControl
            value={placement}
            onChange={setPlacement}
            ariaLabel="Backlight placement"
            options={[
              { value: "behind", label: "Behind widgets" },
              { value: "within", label: "Within widgets" },
              { value: "both", label: "Both" },
            ]}
          />
        </div>
        {ctx.behind && (
          <div className="flex flex-col gap-1.5">
            <span className="text-caption text-muted-foreground">Page light</span>
            <Chips items={BACKLIGHTS.map((b) => b.title)} value={backdrop} onChange={setBackdrop} />
          </div>
        )}
        {ctx.within && (
          <div className="flex flex-col gap-1.5">
            <span className="text-caption text-muted-foreground">Widget light: {WIDGET_STYLES[widgetStyle].note}</span>
            <Chips items={WIDGET_STYLES.map((w) => w.title)} value={widgetStyle} onChange={setWidgetStyle} />
          </div>
        )}
        {ctx.behind && BACKLIGHTS[backdrop].title === "Mood" && (
          <div className="flex max-w-xs flex-col gap-1.5">
            <span className="text-caption text-muted-foreground">Spending vs last month</span>
            <SegmentedControl
              value={trend}
              onChange={setTrend}
              ariaLabel="Spending trend"
              options={[
                { value: "less", label: "Less" },
                { value: "more", label: "More" },
              ]}
            />
          </div>
        )}
        <div className="relative isolate overflow-hidden rounded-xl border border-border bg-background" style={{ height }}>
          {ctx.behind && (
            <div className="absolute inset-x-0 top-0 h-[460px] [mask-image:linear-gradient(to_bottom,black_55%,transparent)]">
              {BACKLIGHTS[backdrop].render({ trend })}
            </div>
          )}
          <div className="relative flex h-full flex-col">{children(ctx)}</div>
        </div>
      </div>
    </VariantGroup>
  );
}
