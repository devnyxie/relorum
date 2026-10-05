"use client";

import { CalendarClock, History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { VariantGroup } from "./variant-group";

type Tone = "overdue" | "soon" | "ok";

interface State {
  label: string;
  tone: Tone;
  month: string;
  day: string;
  date: string;
  days: number;
  relative: string;
  progress: number;
  cadence: string;
  last: string;
}

const STATES: State[] = [
  { label: "Due soon", tone: "soon", month: "Oct", day: "7", date: "Oct 7", days: 2, relative: "in 2 days", progress: 0.93, cadence: "Monthly", last: "28 days ago" },
  { label: "Comfortable", tone: "ok", month: "Oct", day: "25", date: "Oct 25", days: 20, relative: "in 20 days", progress: 0.33, cadence: "Monthly", last: "10 days ago" },
  { label: "Overdue", tone: "overdue", month: "Sep", day: "8", date: "Sep 8", days: 27, relative: "27 days ago", progress: 1, cadence: "Monthly", last: "57 days ago" },
];

const text: Record<Tone, string> = { overdue: "text-destructive", soon: "text-accent", ok: "text-foreground" };
const bar: Record<Tone, string> = { overdue: "bg-destructive", soon: "bg-accent", ok: "bg-muted-foreground/60" };
const tint: Record<Tone, string> = {
  overdue: "bg-destructive/12 text-destructive",
  soon: "bg-accent/15 text-accent",
  ok: "bg-foreground/8 text-muted-foreground",
};

// 1. Two chips: the date is neutral, the relative time carries the colour.
function Chips({ s }: { s: State }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-callout text-muted-foreground">
        <CalendarClock className="size-3.5" aria-hidden />
        {s.date}
      </span>
      <span className={cn("rounded-full px-2.5 py-1 text-callout font-medium", tint[s.tone])}>
        {s.tone === "overdue" ? `Overdue ${s.days} days` : s.relative.replace(/^in/, "In")}
      </span>
    </div>
  );
}

// 2. A big countdown number with the date underneath, a coloured rail on the left.
function Countdown({ s }: { s: State }) {
  const overdue = s.tone === "overdue";
  return (
    <div className="flex items-stretch gap-3">
      <span className={cn("w-0.5 shrink-0 rounded-full", bar[s.tone])} aria-hidden />
      <div className="flex items-baseline gap-2">
        <span className={cn("text-title1 font-semibold leading-none tabular-nums", text[s.tone])}>{s.days}</span>
        <span className="flex flex-col text-caption leading-tight text-muted-foreground">
          <span>{overdue ? "days overdue" : s.days === 1 ? "day left" : "days left"}</span>
          <span>{overdue ? `was due ${s.date}` : `due ${s.date}`}</span>
        </span>
      </div>
    </div>
  );
}

// 3. A cycle progress strip: how far through this billing period, with the date under it.
function Strip({ s }: { s: State }) {
  return (
    <div className="flex max-w-xs flex-col gap-1.5">
      <span className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/8">
        <span className={cn("block h-full rounded-full", bar[s.tone])} style={{ width: `${s.progress * 100}%` }} />
      </span>
      <span className="flex items-center justify-between text-caption text-muted-foreground">
        <span>{s.cadence}</span>
        <span className={s.tone === "ok" ? undefined : text[s.tone]}>
          {s.tone === "overdue" ? `Overdue since ${s.date}` : `${s.date}, ${s.relative}`}
        </span>
      </span>
    </div>
  );
}

// 4. A small calendar leaf (month over day) next to a two-line summary.
function Leaf({ s }: { s: State }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-11 shrink-0 flex-col items-center justify-center overflow-hidden rounded-lg border border-border bg-card">
        <span className={cn("w-full py-px text-center text-caption2 font-semibold uppercase leading-tight text-background", bar[s.tone])}>
          {s.month}
        </span>
        <span className="text-subhead font-semibold leading-tight tabular-nums text-foreground">{s.day}</span>
      </span>
      <span className="flex flex-col">
        <span className={cn("text-callout font-medium", text[s.tone])}>
          {s.tone === "overdue" ? `Overdue by ${s.days} days` : `Due ${s.relative}`}
        </span>
        <span className="flex items-center gap-1 text-caption text-muted-foreground">
          <History className="size-3" aria-hidden />
          {s.cadence}, last {s.last}
        </span>
      </span>
    </div>
  );
}

// 5. One sentence, only the important words coloured.
function Sentence({ s }: { s: State }) {
  return (
    <p className="text-callout text-muted-foreground">
      {s.tone === "overdue" ? (
        <>
          <span className="font-medium text-destructive">Overdue by {s.days} days.</span> It was due {s.date}.
        </>
      ) : (
        <>
          Due <span className={cn("font-medium", s.tone === "soon" ? "text-accent" : "text-foreground")}>{s.relative}</span>, on {s.date}.
        </>
      )}
      {s.tone === "overdue" && (
        <Badge variant="destructive" className="ml-2 align-middle">
          Overdue
        </Badge>
      )}
    </p>
  );
}

const VARIANTS: { title: string; note: string; render: (s: State) => React.ReactNode }[] = [
  { title: "1. Two chips", note: "Date stays neutral, the relative time is the coloured one.", render: (s) => <Chips s={s} /> },
  { title: "2. Countdown", note: "The number of days is the headline.", render: (s) => <Countdown s={s} /> },
  { title: "3. Cycle strip", note: "Shows where you are in the billing period.", render: (s) => <Strip s={s} /> },
  { title: "4. Calendar leaf", note: "A date icon plus a two-line summary with cadence and last payment.", render: (s) => <Leaf s={s} /> },
  { title: "5. Sentence", note: "Plain language, only the key words get colour.", render: (s) => <Sentence s={s} /> },
];

export function StatusLineVariants() {
  return (
    <VariantGroup
      title="Drawer status line, 5 versions"
      description="Replaces 'Next Oct 7 · in 2 days'. Each shown due soon, comfortable and overdue."
    >
      {VARIANTS.map((v) => (
        <div key={v.title} className="flex flex-col gap-3">
          <div>
            <h3 className="text-callout font-medium text-foreground">{v.title}</h3>
            <p className="text-caption text-muted-foreground">{v.note}</p>
          </div>
          <div className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-3">
            {STATES.map((s) => (
              <div key={s.label} className="flex flex-col gap-2">
                <span className="text-caption2 font-medium uppercase tracking-widest text-faint">{s.label}</span>
                {v.render(s)}
              </div>
            ))}
          </div>
        </div>
      ))}
    </VariantGroup>
  );
}
