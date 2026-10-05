"use client";

import { Dumbbell, Droplets, Landmark, Tv, type LucideIcon } from "lucide-react";
import { type ItemType, TYPE_META, formatPrice } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { VariantGroup } from "./variant-group";

type Tone = "overdue" | "soon" | "ok";

interface Sample {
  name: string;
  type: ItemType;
  price: number;
  cadence: string;
  due: string;
  short: string;
  tone: Tone;
  progress: number;
  icon: LucideIcon;
}

const SAMPLES: Sample[] = [
  { name: "Gym membership", type: "obligation", price: 94.99, cadence: "Monthly", due: "27 days overdue", short: "27d late", tone: "overdue", progress: 1, icon: Dumbbell },
  { name: "Netflix", type: "subscription", price: 55, cadence: "Monthly", due: "in 2 days", short: "2d", tone: "soon", progress: 0.93, icon: Tv },
  { name: "Water filter", type: "durable", price: 129, cadence: "Every 6 months", due: "in 18 days", short: "18d", tone: "ok", progress: 0.9, icon: Droplets },
  { name: "Autopay (BLIK)", type: "obligation", price: 3454.99, cadence: "Monthly", due: "in 12 days", short: "12d", tone: "ok", progress: 0.6, icon: Landmark },
];

const toneText: Record<Tone, string> = {
  overdue: "text-destructive",
  soon: "text-accent",
  ok: "text-muted-foreground",
};

const money = (n: number) => formatPrice(n, "PLN");

function Tile({ sample, className, size = "md" }: { sample: Sample; className?: string; size?: "md" | "sm" }) {
  const color = TYPE_META[sample.type].colorVar;
  const Icon = sample.icon;
  return (
    <div
      className={cn("flex items-center justify-center", className)}
      style={{ backgroundColor: `color-mix(in oklab, ${color} 9%, transparent)` }}
    >
      <span
        className={cn("flex items-center justify-center rounded-xl", size === "md" ? "size-12" : "size-10")}
        style={{ backgroundColor: `color-mix(in oklab, ${color} 18%, transparent)`, color }}
      >
        <Icon className={size === "md" ? "size-6" : "size-5"} />
      </span>
    </div>
  );
}

const shell = "overflow-hidden rounded-lg bg-card ring-1 ring-foreground/10";

// 1. Everything left-aligned and muted; due date is the only coloured line.
function QuietStack({ s }: { s: Sample }) {
  return (
    <div className={shell}>
      <Tile sample={s} className="aspect-[5/3] border-b border-border" />
      <div className="flex flex-col gap-0.5 p-3">
        <span className="truncate text-footnote font-medium text-foreground">{s.name}</span>
        <span className="truncate text-caption text-muted-foreground">
          {money(s.price)} · {s.cadence}
        </span>
        <span className={cn("mt-1.5 text-caption", toneText[s.tone])}>{s.due}</span>
      </div>
    </div>
  );
}

// 2. Name gets its own lines; a hairline footer splits due (left) and price (right).
function FooterSplit({ s }: { s: Sample }) {
  return (
    <div className={shell}>
      <Tile sample={s} className="aspect-square border-b border-border" />
      <div className="p-3 pb-0">
        <span className="line-clamp-2 min-h-8 text-footnote font-medium leading-4 text-foreground">{s.name}</span>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-border px-3 py-2 text-caption">
        <span className={cn("truncate", toneText[s.tone])}>{s.due}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">{money(s.price)}</span>
      </div>
    </div>
  );
}

// 3. Price is the headline; due floats as a chip inside the tile.
function HeroPrice({ s }: { s: Sample }) {
  return (
    <div className={shell}>
      <div className="relative">
        <Tile sample={s} className="aspect-[4/3] border-b border-border" />
        <span
          className={cn(
            "absolute right-2 top-2 rounded-full bg-background/70 px-2 py-0.5 text-caption2 backdrop-blur",
            toneText[s.tone],
          )}
        >
          {s.due}
        </span>
      </div>
      <div className="flex flex-col gap-0.5 p-3">
        <span className="truncate text-caption text-muted-foreground">{s.name}</span>
        <span className="text-subhead font-semibold tabular-nums text-foreground">{money(s.price)}</span>
        <span className="text-caption2 text-muted-foreground">{s.cadence}</span>
      </div>
    </div>
  );
}

// 4. A wallet-style horizontal card: no square tile, everything on one baseline.
function WalletRow({ s }: { s: Sample }) {
  return (
    <div className={cn(shell, "flex items-center gap-3 p-3")}>
      <Tile sample={s} size="sm" className="size-12 shrink-0 rounded-xl" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-footnote font-medium text-foreground">{s.name}</span>
        <span className="truncate text-caption text-muted-foreground">
          {s.cadence} · <span className={toneText[s.tone]}>{s.due}</span>
        </span>
      </div>
      <span className="shrink-0 text-footnote tabular-nums text-foreground">{money(s.price)}</span>
    </div>
  );
}

// 5. A thin bar along the tile shows how far through the cycle it is; days left top-right.
function TimeBar({ s }: { s: Sample }) {
  const color = TYPE_META[s.type].colorVar;
  return (
    <div className={shell}>
      <div className="relative">
        <Tile sample={s} className="aspect-[5/3]" />
        <span className={cn("absolute right-2.5 top-2 text-caption2 font-medium tabular-nums", toneText[s.tone])}>
          {s.short}
        </span>
        <span className="absolute inset-x-0 bottom-0 h-1 bg-foreground/5">
          <span className="block h-full rounded-r-full" style={{ width: `${s.progress * 100}%`, backgroundColor: color }} />
        </span>
      </div>
      <div className="flex flex-col gap-0.5 p-3">
        <span className="truncate text-footnote font-medium text-foreground">{s.name}</span>
        <span className="truncate text-caption text-muted-foreground">
          {money(s.price)} · {s.cadence}
        </span>
      </div>
    </div>
  );
}

const VARIANTS: { id: string; title: string; note: string; wide?: boolean; render: (s: Sample) => React.ReactNode }[] = [
  { id: "1", title: "1. Quiet stack", note: "One muted info line; due date is the only colour.", render: (s) => <QuietStack s={s} /> },
  { id: "2", title: "2. Footer split", note: "Name never shares a line; due left, price right under a hairline.", render: (s) => <FooterSplit s={s} /> },
  { id: "3", title: "3. Price first", note: "Price is the headline, due is a chip in the tile.", render: (s) => <HeroPrice s={s} /> },
  { id: "4", title: "4. Wallet row", note: "Horizontal card: icon, name + due, price trailing.", wide: true, render: (s) => <WalletRow s={s} /> },
  { id: "5", title: "5. Cycle bar", note: "A bar shows progress to the due date; days left top-right.", render: (s) => <TimeBar s={s} /> },
];

export function ItemCardVariants() {
  return (
    <VariantGroup
      title="Tracked card, 5 versions"
      description="Same four samples in each: overdue, due soon, comfortable, long name with a big price."
    >
      {VARIANTS.map((v) => (
        <div key={v.id} className="flex flex-col gap-3">
          <div>
            <h3 className="text-callout font-medium text-foreground">{v.title}</h3>
            <p className="text-caption text-muted-foreground">{v.note}</p>
          </div>
          <div className={cn("grid gap-3", v.wide ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2 sm:grid-cols-4")}>
            {SAMPLES.map((s) => (
              <div key={s.name}>{v.render(s)}</div>
            ))}
          </div>
        </div>
      ))}
    </VariantGroup>
  );
}
