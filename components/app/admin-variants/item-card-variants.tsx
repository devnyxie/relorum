"use client";

import { CalendarClock, Dumbbell, Droplets, History, Landmark, Tv, type LucideIcon } from "lucide-react";
import { type ItemType, TYPE_META, formatPrice } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { VariantGroup } from "./variant-group";

type Tone = "overdue" | "soon" | "ok";

interface Sample {
  name: string;
  type: ItemType;
  price: number;
  cadence: string;
  tone: Tone;
  days: number;
  date: string;
  month: string;
  day: string;
  progress: number;
  icon: LucideIcon;
}

const SAMPLES: Sample[] = [
  { name: "Gym membership", type: "obligation", price: 94.99, cadence: "Monthly", tone: "overdue", days: 27, date: "Sep 8", month: "Sep", day: "8", progress: 1, icon: Dumbbell },
  { name: "Netflix", type: "subscription", price: 55, cadence: "Monthly", tone: "soon", days: 2, date: "Oct 7", month: "Oct", day: "7", progress: 0.93, icon: Tv },
  { name: "Water filter", type: "durable", price: 129, cadence: "Every 6 months", tone: "ok", days: 18, date: "Oct 25", month: "Oct", day: "25", progress: 0.9, icon: Droplets },
  { name: "Autopay (BLIK)", type: "obligation", price: 3454.99, cadence: "Monthly", tone: "ok", days: 12, date: "Oct 19", month: "Oct", day: "19", progress: 0.6, icon: Landmark },
];

const text: Record<Tone, string> = { overdue: "text-destructive", soon: "text-accent", ok: "text-muted-foreground" };
const strong: Record<Tone, string> = { overdue: "text-destructive", soon: "text-accent", ok: "text-foreground" };
const fill: Record<Tone, string> = { overdue: "bg-destructive", soon: "bg-accent", ok: "bg-muted-foreground/60" };
const chip: Record<Tone, string> = {
  overdue: "bg-destructive/12 text-destructive",
  soon: "bg-accent/15 text-accent",
  ok: "bg-foreground/8 text-muted-foreground",
};

const money = (n: number) => formatPrice(n, "PLN");
const colorOf = (s: Sample) => TYPE_META[s.type].colorVar;
const wash = (s: Sample, pct: number) => `color-mix(in oklab, ${colorOf(s)} ${pct}%, transparent)`;
const when = (s: Sample) => (s.tone === "overdue" ? `${s.days}d overdue` : `in ${s.days}d`);
const whenLong = (s: Sample) => (s.tone === "overdue" ? `${s.days} days overdue` : `in ${s.days} days`);

const shell = "overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10";

function Glyph({ s, size = 40 }: { s: Sample; size?: number }) {
  const Icon = s.icon;
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-xl"
      style={{ width: size, height: size, backgroundColor: wash(s, 16), color: colorOf(s) }}
    >
      <Icon style={{ width: size * 0.5, height: size * 0.5 }} />
    </span>
  );
}

function Ring({ s, size = 56, children }: { s: Sample; size?: number; children: React.ReactNode }) {
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={3} className="stroke-foreground/10" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - s.progress)}
          className={cn(s.tone === "overdue" ? "stroke-destructive" : s.tone === "soon" ? "stroke-accent" : "")}
          style={s.tone === "ok" ? { stroke: colorOf(s) } : undefined}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center">{children}</span>
    </span>
  );
}

function Head({ s }: { s: Sample }) {
  return (
    <div className="flex items-center gap-2.5">
      <Glyph s={s} size={36} />
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-footnote font-medium text-foreground">{s.name}</span>
        <span className="truncate text-caption tabular-nums text-muted-foreground">{money(s.price)}</span>
      </div>
    </div>
  );
}

function WithStatus({ s, children }: { s: Sample; children: React.ReactNode }) {
  return (
    <div className={cn(shell, "flex flex-col gap-3 p-3")}>
      <Head s={s} />
      {children}
    </div>
  );
}

// 1-5 carry the five drawer status lines onto the card unchanged.

function Chips({ s }: { s: Sample }) {
  return (
    <WithStatus s={s}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-caption text-muted-foreground">
          <CalendarClock className="size-3" aria-hidden />
          {s.date}
        </span>
        <span className={cn("rounded-full px-2 py-0.5 text-caption font-medium", chip[s.tone])}>
          {s.tone === "overdue" ? `Overdue ${s.days} days` : `In ${s.days} days`}
        </span>
      </div>
    </WithStatus>
  );
}

function Countdown({ s }: { s: Sample }) {
  const overdue = s.tone === "overdue";
  return (
    <WithStatus s={s}>
      <div className="flex items-stretch gap-2.5">
        <span className={cn("w-0.5 shrink-0 rounded-full", fill[s.tone])} aria-hidden />
        <div className="flex items-baseline gap-2">
          <span className={cn("text-title1 font-semibold leading-none tabular-nums", strong[s.tone])}>{s.days}</span>
          <span className="flex flex-col text-caption leading-tight text-muted-foreground">
            <span>{overdue ? "days overdue" : "days left"}</span>
            <span>{overdue ? `was due ${s.date}` : `due ${s.date}`}</span>
          </span>
        </div>
      </div>
    </WithStatus>
  );
}

function Strip({ s }: { s: Sample }) {
  return (
    <WithStatus s={s}>
      <div className="flex flex-col gap-1.5">
        <span className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/8">
          <span className={cn("block h-full rounded-full", fill[s.tone])} style={{ width: `${s.progress * 100}%` }} />
        </span>
        <span className="flex items-center justify-between gap-2 text-caption text-muted-foreground">
          <span className="truncate">{s.cadence}</span>
          <span className={cn("shrink-0", s.tone !== "ok" && text[s.tone])}>
            {s.tone === "overdue" ? `Overdue since ${s.date}` : s.date}
          </span>
        </span>
      </div>
    </WithStatus>
  );
}

function Leaf({ s }: { s: Sample }) {
  return (
    <WithStatus s={s}>
      <div className="flex items-center gap-2.5">
        <span className="flex size-10 shrink-0 flex-col items-center overflow-hidden rounded-lg border border-border bg-card">
          <span className={cn("w-full text-center text-caption2 font-semibold uppercase leading-4 text-background", fill[s.tone])}>
            {s.month}
          </span>
          <span className="text-subhead font-semibold leading-5 tabular-nums text-foreground">{s.day}</span>
        </span>
        <span className="flex min-w-0 flex-col">
          <span className={cn("truncate text-caption font-medium", strong[s.tone])}>
            {s.tone === "overdue" ? `Overdue by ${s.days} days` : `Due in ${s.days} days`}
          </span>
          <span className="flex items-center gap-1 truncate text-caption2 text-muted-foreground">
            <History className="size-3 shrink-0" aria-hidden />
            {s.cadence}
          </span>
        </span>
      </div>
    </WithStatus>
  );
}

function Sentence({ s }: { s: Sample }) {
  return (
    <WithStatus s={s}>
      <p className="text-caption text-muted-foreground">
        {s.tone === "overdue" ? (
          <>
            <span className="font-medium text-destructive">Overdue by {s.days} days.</span> It was due {s.date}.
          </>
        ) : (
          <>
            Due <span className={cn("font-medium", strong[s.tone])}>in {s.days} days</span>, on {s.date}.
          </>
        )}
      </p>
    </WithStatus>
  );
}

// 6. The icon sits inside a ring that fills as the cycle runs out.
function RingIcon({ s }: { s: Sample }) {
  const Icon = s.icon;
  return (
    <div className={cn(shell, "flex flex-col items-center gap-2 p-4 text-center")}>
      <Ring s={s} size={64}>
        <Icon className="size-6" style={{ color: colorOf(s) }} />
      </Ring>
      <div className="flex w-full flex-col">
        <span className="truncate text-footnote font-medium text-foreground">{s.name}</span>
        <span className="text-caption tabular-nums text-muted-foreground">{money(s.price)}</span>
      </div>
      <span className={cn("rounded-full px-2 py-0.5 text-caption2 font-medium", chip[s.tone])}>{when(s)}</span>
    </div>
  );
}

// 7. Washed with the type colour; an oversized faded icon is the watermark.
function Watermark({ s }: { s: Sample }) {
  const Icon = s.icon;
  return (
    <div className="relative overflow-hidden rounded-xl p-4 ring-1 ring-foreground/10" style={{ backgroundColor: wash(s, 10) }}>
      <Icon className="absolute -right-3 -top-3 size-20 -rotate-12 opacity-[0.14]" style={{ color: colorOf(s) }} />
      <div className="relative flex min-h-24 flex-col justify-between gap-6">
        <span className={cn("w-fit rounded-full bg-background/70 px-2 py-0.5 text-caption2 font-medium backdrop-blur", strong[s.tone])}>
          {when(s)}
        </span>
        <div className="flex flex-col">
          <span className="truncate text-footnote font-medium text-foreground">{s.name}</span>
          <span className="text-subhead font-semibold tabular-nums text-foreground">{money(s.price)}</span>
        </div>
      </div>
    </div>
  );
}

// 8. Ticket stub: identity above a dashed perforation, due and price below.
function Ticket({ s }: { s: Sample }) {
  return (
    <div className={cn(shell, "relative flex flex-col")}>
      <div className="flex items-center gap-2.5 p-3">
        <Glyph s={s} size={32} />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-footnote font-medium text-foreground">{s.name}</span>
          <span className="truncate text-caption2 text-muted-foreground">{s.cadence}</span>
        </div>
      </div>
      <div className="relative border-t border-dashed border-border">
        <span className="absolute -left-1.5 -top-1.5 size-3 rounded-full bg-background ring-1 ring-foreground/10" aria-hidden />
        <span className="absolute -right-1.5 -top-1.5 size-3 rounded-full bg-background ring-1 ring-foreground/10" aria-hidden />
      </div>
      <div className="flex items-baseline justify-between gap-2 px-3 pb-3 pt-2.5">
        <span className={cn("text-caption font-medium", strong[s.tone])}>{when(s)}</span>
        <span className="text-callout font-semibold tabular-nums text-foreground">{money(s.price)}</span>
      </div>
    </div>
  );
}

// 9. Type-coloured gradient with a frosted info panel floating on it.
function Glass({ s }: { s: Sample }) {
  const Icon = s.icon;
  return (
    <div
      className="relative flex aspect-4/5 flex-col justify-between overflow-hidden rounded-2xl p-2 ring-1 ring-foreground/10"
      style={{ backgroundImage: `linear-gradient(160deg, ${wash(s, 38)}, ${wash(s, 8)})` }}
    >
      <div className="flex items-start justify-between p-1.5">
        <Icon className="size-7" style={{ color: colorOf(s) }} />
        <span className={cn("rounded-full bg-background/60 px-2 py-0.5 text-caption2 font-medium backdrop-blur-md", strong[s.tone])}>
          {when(s)}
        </span>
      </div>
      <div className="rounded-xl bg-background/65 p-2.5 shadow-sm backdrop-blur-xl">
        <span className="block truncate text-footnote font-medium text-foreground">{s.name}</span>
        <span className="block text-caption tabular-nums text-muted-foreground">
          {money(s.price)} · {s.cadence}
        </span>
      </div>
    </div>
  );
}

// 10. Dense list row: mini ring as the leading mark, due on a second line.
function Dense({ s }: { s: Sample }) {
  const Icon = s.icon;
  return (
    <div className={cn(shell, "flex items-center gap-3 px-3 py-2.5")}>
      <Ring s={s} size={36}>
        <Icon className="size-4" style={{ color: colorOf(s) }} />
      </Ring>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-footnote font-medium text-foreground">{s.name}</span>
        <span className={cn("truncate text-caption", text[s.tone])}>
          {whenLong(s)} · {s.date}
        </span>
      </div>
      <div className="flex shrink-0 flex-col items-end">
        <span className="text-footnote tabular-nums text-foreground">{money(s.price)}</span>
        <span className="text-caption2 text-muted-foreground">{s.cadence.replace("Every ", "")}</span>
      </div>
    </div>
  );
}

const VARIANTS: { title: string; note: string; wide?: boolean; render: (s: Sample) => React.ReactNode }[] = [
  { title: "1. Two chips", note: "Drawer status line: date stays neutral, the relative time is coloured.", render: (s) => <Chips s={s} /> },
  { title: "2. Countdown", note: "Drawer status line: rail, big day count, two-line caption.", render: (s) => <Countdown s={s} /> },
  { title: "3. Cycle strip", note: "Drawer status line: progress bar, cadence left, date right.", render: (s) => <Strip s={s} /> },
  { title: "4. Calendar leaf", note: "Drawer status line: date leaf with a two-line summary.", render: (s) => <Leaf s={s} /> },
  { title: "5. Sentence", note: "Drawer status line: plain language, key words coloured.", render: (s) => <Sentence s={s} /> },
  { title: "6. Ring icon", note: "Icon inside a progress ring; the ring is the countdown.", render: (s) => <RingIcon s={s} /> },
  { title: "7. Watermark", note: "Washed with the type colour, oversized faded icon behind.", render: (s) => <Watermark s={s} /> },
  { title: "8. Ticket stub", note: "Dashed perforation separates what it is from what is due.", render: (s) => <Ticket s={s} /> },
  { title: "9. Frosted", note: "Gradient poster with a translucent info panel.", render: (s) => <Glass s={s} /> },
  { title: "10. Dense row", note: "Compact list row: mini ring, due line, price and cadence trailing.", wide: true, render: (s) => <Dense s={s} /> },
];

export function ItemCardVariants() {
  return (
    <VariantGroup
      title="Tracked card, 10 versions"
      description="Same four samples in each: overdue, due soon, comfortable, long name with a big price."
    >
      {VARIANTS.map((v) => (
        <div key={v.title} className="flex flex-col gap-3">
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
