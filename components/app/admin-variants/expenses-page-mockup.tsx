"use client";

import { useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { formatPrice } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { BACKLIGHTS } from "./backlight-variants";
import { VariantGroup } from "./variant-group";

type Placement = "behind" | "within" | "both";

const BLUE = "var(--accent)";
const GREEN = "var(--type-consumable)";
const PINK = "var(--type-obligation)";

// Four ways a single widget can carry its own light.
const WIDGET_STYLES = [
  { title: "A. Corner glow", note: "A blurred blob in each card's corner, tinted per widget." },
  { title: "B. Edge light", note: "A light slowly travelling around the card's border." },
  { title: "C. Underglow", note: "A coloured halo beneath the card, breathing." },
  { title: "D. Tinted glass", note: "A soft colour wash and a top highlight, no motion." },
] as const;

function WidgetLight({ style, color, behind }: { style: number; color: string; behind: boolean }) {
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
      <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
        <motion.span
          className="absolute left-1/2 top-1/2 aspect-square w-[160%] -translate-x-1/2 -translate-y-1/2"
          style={{ background: `conic-gradient(from 0deg, transparent 0 70%, ${color} 90%, transparent)`, opacity: 0.55 }}
          animate={reduce ? undefined : { rotate: 360 }}
          transition={{ duration: 9, repeat: Infinity, ease: "linear" }}
        />
        <span className={cn("absolute inset-px rounded-[inherit]", behind ? "bg-card/80 backdrop-blur-xl" : "bg-card")} />
      </span>
    );
  }
  if (style === 2) {
    return (
      <motion.span
        aria-hidden
        className="pointer-events-none absolute inset-x-6 -bottom-3 -z-10 h-8 rounded-full blur-xl"
        style={{ backgroundColor: color }}
        initial={{ opacity: 0.35 }}
        animate={reduce ? undefined : { opacity: [0.25, 0.5, 0.25] }}
        transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
      />
    );
  }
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

function Widget({
  label,
  value,
  note,
  color,
  light,
  style,
  behind,
}: {
  label: string;
  value: string;
  note: string;
  color: string;
  light: boolean;
  style: number;
  behind: boolean;
}) {
  return (
    <div
      className={cn(
        "relative isolate rounded-xl ring-1 ring-foreground/10",
        behind ? "bg-card/60 backdrop-blur-xl" : "bg-card",
        light && style !== 1 && "overflow-hidden",
        light && style === 2 && "overflow-visible",
      )}
    >
      {light && <WidgetLight style={style} color={color} behind={behind} />}
      <div className="relative flex flex-col gap-1 p-4">
        <span className="flex items-center justify-between text-caption2 font-semibold uppercase tracking-wide text-faint">
          {label}
          <ChevronRight className="size-3.5" aria-hidden />
        </span>
        <span className="text-title1 font-semibold tracking-tight tabular-nums text-foreground">{value}</span>
        <span className="text-caption text-muted-foreground">{note}</span>
      </div>
    </div>
  );
}

const BARS = [38, 52, 44, 70, 58, 82];
const ROWS = [
  ["Aug 25", "IKEA Retail", "Shopping", "-194.97"],
  ["Aug 25", "Biedronka", "Groceries", "-69.92"],
  ["Aug 24", "Kuchnia Marche", "Dining", "-70.86"],
  ["Aug 22", "Netflix", "Entertainment", "-55.00"],
  ["Aug 19", "Family Member", "Other", "+280.00"],
];

function MockPage({ placement, backdrop, widgetStyle }: { placement: Placement; backdrop: number; widgetStyle: number }) {
  const frame = useRef<HTMLDivElement>(null);
  const behind = placement !== "within";
  const within = placement !== "behind";
  const cardClass = cn("rounded-xl ring-1 ring-foreground/10", behind ? "bg-card/60 backdrop-blur-xl" : "bg-card");

  return (
    <div ref={frame} className="relative isolate h-[640px] overflow-hidden rounded-xl border border-border bg-background">
      {behind && (
        <div className="absolute inset-x-0 top-0 h-[460px] [mask-image:linear-gradient(to_bottom,black_55%,transparent)]">
          {BACKLIGHTS[backdrop].render(frame)}
        </div>
      )}

      <div className="pointer-events-none relative flex h-full flex-col">
        <div className="flex shrink-0 items-center justify-between border-b border-border bg-surface/60 px-5 py-3 backdrop-blur-xl">
          <span className="text-headline font-medium tracking-tight text-foreground">Expenses</span>
          <span className="rounded-md border border-border px-2.5 py-1 text-caption text-foreground">Re-categorize</span>
        </div>

        <div className="flex flex-col gap-3 p-5">
          <div className="grid grid-cols-3 gap-3">
            <Widget label="Balance" value={formatPrice(4528.48, "PLN")} note="Across 1 account" color={BLUE} light={within} style={widgetStyle} behind={behind} />
            <Widget label="Flexible" value={formatPrice(1180, "PLN")} note="Yours to save without running short" color={GREEN} light={within} style={widgetStyle} behind={behind} />
            <Widget label="Spent this month" value={formatPrice(2140.2, "PLN")} note="12% less than last month" color={PINK} light={within} style={widgetStyle} behind={behind} />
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
  const [backdrop, setBackdrop] = useState(1);
  const [widgetStyle, setWidgetStyle] = useState(0);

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
        <MockPage placement={placement} backdrop={backdrop} widgetStyle={widgetStyle} />
      </div>
    </VariantGroup>
  );
}
