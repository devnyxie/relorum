"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ChevronRight, PiggyBank, TrendingDown, Wallet, type LucideIcon } from "lucide-react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { formatPrice } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { BACKLIGHTS, type Trend } from "./backlight-variants";
import { VariantGroup } from "./variant-group";

type Placement = "behind" | "within" | "both";

const BLUE = "var(--accent)";
const GREEN = "var(--type-consumable)";
const PINK = "var(--type-obligation)";

// Ways a single widget can carry its own light.
const WIDGET_STYLES = [
  { title: "Corner glow", note: "A blurred blob in each card's corner, tinted per widget." },
  { title: "Tinted glass", note: "A soft colour wash and a top highlight, no motion." },
  { title: "Sheen", note: "A diagonal highlight sweeps across the card on hover." },
  { title: "Pointer light", note: "A soft light follows the cursor inside the card." },
  { title: "Level fill", note: "A tint rises from the bottom to show how full the figure is." },
  { title: "Icon halo", note: "Only a small icon chip glows, the card stays calm." },
  { title: "Rim light", note: "A fine gradient edge, bright at the top-left." },
  { title: "Number aura", note: "A blurred copy of the figure glows behind it." },
] as const;

interface WidgetProps {
  label: string;
  value: string;
  note: string;
  color: string;
  icon: LucideIcon;
  level: number;
}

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

function Widget({ label, value, note, color, icon: Icon, level, light, style, behind }: WidgetProps & { light: boolean; style: number; behind: boolean }) {
  function track(e: React.PointerEvent<HTMLDivElement>) {
    if (style !== 3) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  }

  return (
    <div
      onPointerMove={track}
      className={cn(
        "group relative isolate overflow-hidden rounded-xl ring-1 ring-foreground/10",
        behind ? "bg-card/60 backdrop-blur-xl" : "bg-card",
      )}
    >
      {light && <WidgetLight style={style} color={color} level={level} />}
      <div className="relative flex flex-col gap-1 p-4">
        <span className="flex items-center justify-between text-caption2 font-semibold uppercase tracking-wide text-faint">
          <span className="flex items-center gap-2">
            {light && style === 5 && (
              <span className="relative flex size-6 items-center justify-center rounded-md" style={{ color }}>
                <span aria-hidden className="absolute inset-0 rounded-md opacity-60 blur-md" style={{ backgroundColor: color }} />
                <span aria-hidden className="absolute inset-0 rounded-md" style={{ backgroundColor: `color-mix(in oklab, ${color} 22%, var(--card))` }} />
                <Icon className="relative size-3.5" />
              </span>
            )}
            {label}
          </span>
          <ChevronRight className="size-3.5" aria-hidden />
        </span>
        <span className="relative text-title1 font-semibold tracking-tight tabular-nums text-foreground">
          {light && style === 7 && (
            <span aria-hidden className="absolute inset-0 select-none opacity-60 blur-md" style={{ color }}>
              {value}
            </span>
          )}
          <span className="relative">{value}</span>
        </span>
        <span className="text-caption text-muted-foreground">{note}</span>
      </div>
    </div>
  );
}

const WIDGETS: WidgetProps[] = [
  { label: "Balance", value: formatPrice(4528.48, "PLN"), note: "Across 1 account", color: BLUE, icon: Wallet, level: 0.72 },
  { label: "Flexible", value: formatPrice(1180, "PLN"), note: "Yours to save without running short", color: GREEN, icon: PiggyBank, level: 0.26 },
  { label: "Spent this month", value: formatPrice(2140.2, "PLN"), note: "12% less than last month", color: PINK, icon: TrendingDown, level: 0.55 },
];

const BARS = [38, 52, 44, 70, 58, 82];
const ROWS = [
  ["Aug 25", "IKEA Retail", "Shopping", "-194.97"],
  ["Aug 25", "Biedronka", "Groceries", "-69.92"],
  ["Aug 24", "Kuchnia Marche", "Dining", "-70.86"],
  ["Aug 22", "Netflix", "Entertainment", "-55.00"],
  ["Aug 19", "Family Member", "Other", "+280.00"],
];

function MockPage({ placement, backdrop, widgetStyle, trend }: { placement: Placement; backdrop: number; widgetStyle: number; trend: Trend }) {
  const behind = placement !== "within";
  const within = placement !== "behind";
  const cardClass = cn("rounded-xl ring-1 ring-foreground/10", behind ? "bg-card/60 backdrop-blur-xl" : "bg-card");

  return (
    <div className="relative isolate h-[640px] overflow-hidden rounded-xl border border-border bg-background">
      {behind && (
        <div className="absolute inset-x-0 top-0 h-[460px] [mask-image:linear-gradient(to_bottom,black_55%,transparent)]">
          {BACKLIGHTS[backdrop].render({ trend })}
        </div>
      )}

      <div className="relative flex h-full flex-col">
        <div className="flex shrink-0 items-center justify-between border-b border-border bg-surface/60 px-5 py-3 backdrop-blur-xl">
          <span className="text-headline font-medium tracking-tight text-foreground">Expenses</span>
          <span className="rounded-md border border-border px-2.5 py-1 text-caption text-foreground">Re-categorize</span>
        </div>

      <div className="flex flex-col gap-3 p-5">
          <div className="grid grid-cols-3 gap-3">
            {WIDGETS.map((w) => (
              <Widget key={w.label} {...w} light={within} style={widgetStyle} behind={behind} />
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className={cn(cardClass, "p-4")}>
              <span className="text-caption2 font-medium uppercase tracking-widest text-faint">By category</span>
              <div className="mt-3 flex flex-col gap-2">
                {[["Shopping", 82], ["Groceries", 61], ["Dining", 34]].map(([name, v]) => (
                  <div key={name} className="flex items-center gap-2 text-caption text-muted-foreground">
                    <span className="w-16 shrink-0">{name}</span>
                    <span className="h-2 rounded-full bg-foreground/30" style={{ width: `${v}%` }} />
                  </div>
                ))}
              </div>
            </div>
            <div className={cn(cardClass, "p-4")}>
              <span className="text-caption2 font-medium uppercase tracking-widest text-faint">Last 6 months</span>
              <div className="mt-3 flex h-16 items-end gap-2">
                {BARS.map((h, i) => (
                  <span key={i} className="flex-1 rounded-t bg-foreground/30" style={{ height: `${h}%` }} />
                ))}
              </div>
            </div>
          </div>

          <div className={cn(cardClass, "px-4 py-3")}>
            <span className="text-caption2 font-medium uppercase tracking-widest text-faint">All transactions</span>
            <div className="mt-2 flex flex-col divide-y divide-border/50">
              {ROWS.map(([date, name, category, amount]) => (
                <div key={name} className="grid grid-cols-[4rem_1fr_7rem_5rem] items-center py-1.5 text-footnote">
                  <span className="text-muted-foreground">{date}</span>
                  <span className="text-foreground">{name}</span>
                  <span className="text-caption text-muted-foreground">{category}</span>
                  <span className={cn("text-right tabular-nums", amount.startsWith("+") ? "text-type-consumable" : "text-foreground")}>{amount}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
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

export function ExpensesPageMockup() {
  const [placement, setPlacement] = useState<Placement>("behind");
  const [backdrop, setBackdrop] = useState(0);
  const [widgetStyle, setWidgetStyle] = useState(0);
  const [trend, setTrend] = useState<Trend>("less");

  return (
    <VariantGroup
      title="Expenses page mockup"
      description="The whole page with light behind the widgets, inside each widget, or both. Pick a combination to compare."
    >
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
        {placement !== "within" && (
          <div className="flex flex-col gap-1.5">
            <span className="text-caption text-muted-foreground">Page light</span>
            <Chips items={BACKLIGHTS.map((b) => b.title)} value={backdrop} onChange={setBackdrop} />
          </div>
        )}
        {placement !== "behind" && (
          <div className="flex flex-col gap-1.5">
            <span className="text-caption text-muted-foreground">Widget light: {WIDGET_STYLES[widgetStyle].note}</span>
            <Chips items={WIDGET_STYLES.map((w) => w.title)} value={widgetStyle} onChange={setWidgetStyle} />
          </div>
        )}
        {placement !== "within" && BACKLIGHTS[backdrop].title === "Mood" && (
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
        <MockPage placement={placement} backdrop={backdrop} widgetStyle={widgetStyle} trend={trend} />
      </div>
    </VariantGroup>
  );
}
