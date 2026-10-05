"use client";

import { CalendarClock, Clock, Dumbbell, Home, PlaneTakeoff, Tv, Zap, type LucideIcon } from "lucide-react";
import { formatPrice } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { BLUE, GREEN, INDIGO, LightPlayground, LitCard, LitIcon, LitNumber, PINK, type LightContext } from "./light-playground";

const GOALS = [
  { name: "Holiday in Lisbon", saved: 4200, target: 12000, icon: PlaneTakeoff },
  { name: "Emergency fund", saved: 8600, target: 10000, icon: Home },
];

const DUE: { name: string; price: number; when: string; tone: "soon" | "ok" | "late"; icon: LucideIcon }[] = [
  { name: "Gym membership", price: 94.99, when: "17d late", tone: "late", icon: Dumbbell },
  { name: "Netflix", price: 55, when: "in 2d", tone: "soon", icon: Tv },
  { name: "Electricity", price: 131.44, when: "in 9d", tone: "ok", icon: Zap },
  { name: "Rent", price: 1850, when: "in 25d", tone: "ok", icon: CalendarClock },
];

const toneText = { late: "text-destructive", soon: "text-accent", ok: "text-muted-foreground" };
const TREND = "0,70 40,58 80,64 120,42 160,50 200,28";
const label = "text-caption2 font-medium uppercase tracking-widest text-faint";

function Page({ ctx }: { ctx: LightContext }) {
  return (
    <>
      <div className="flex shrink-0 items-center justify-between border-b border-border bg-surface/60 px-5 py-3 backdrop-blur-xl">
        <span className="text-headline font-medium tracking-tight text-foreground">Good evening, Tim</span>
        <span className="flex items-center gap-1 rounded-full bg-accent/10 px-2.5 py-1 text-caption2 font-medium text-accent">
          <Clock className="size-3" />3 due this week
        </span>
      </div>

      <div className="mx-auto flex w-full max-w-xl flex-col gap-3 p-5">
        <LitCard ctx={ctx} color={BLUE} level={0.64}>
          <div className="flex flex-col gap-1 p-4">
            <span className={label}>Tracked monthly</span>
            <span className="text-title1 font-semibold leading-none tabular-nums text-foreground">
              <LitNumber ctx={ctx} color={BLUE}>
                {formatPrice(6340.2, "PLN")}
              </LitNumber>
            </span>
            <span className="mt-1 text-caption text-muted-foreground">Recurring cost across 8 tracked items</span>
          </div>
        </LitCard>

        <LitCard ctx={ctx} color={GREEN} level={0.5}>
          <div className="flex flex-col gap-3 p-4">
            <span className={label}>Goals</span>
            {GOALS.map((g) => (
              <div key={g.name} className="flex items-center gap-3">
                <LitIcon ctx={ctx} icon={g.icon} color={GREEN} />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex items-baseline justify-between text-footnote">
                    <span className="text-foreground">{g.name}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {formatPrice(g.saved, "PLN")} of {formatPrice(g.target, "PLN")}
                    </span>
                  </div>
                  <span className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
                    <span className="block h-full rounded-full" style={{ width: `${(g.saved / g.target) * 100}%`, backgroundColor: GREEN }} />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </LitCard>

        <LitCard ctx={ctx} color={INDIGO} level={0.4}>
          <div className="px-4 py-3">
            <span className={label}>Due soon</span>
            <div className="mt-1 flex flex-col divide-y divide-border/50">
              {DUE.map((d) => (
                <div key={d.name} className="flex items-center gap-3 py-2">
                  <LitIcon ctx={ctx} icon={d.icon} color={INDIGO} />
                  <span className="flex-1 text-footnote text-foreground">{d.name}</span>
                  <span className="text-caption tabular-nums text-muted-foreground">{formatPrice(d.price, "PLN")}</span>
                  <span className={cn("w-14 text-right text-caption tabular-nums", toneText[d.tone])}>{d.when}</span>
                </div>
              ))}
            </div>
          </div>
        </LitCard>

        <LitCard ctx={ctx} color={PINK} level={0.3}>
          <div className="p-4">
            <span className={label}>Monthly spend trend</span>
            <svg viewBox="0 0 200 80" preserveAspectRatio="none" className="mt-3 h-20 w-full" aria-hidden>
              <polyline points={TREND} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
          </div>
        </LitCard>
      </div>
    </>
  );
}

export function HomePageMockup() {
  return (
    <LightPlayground
      title="Home page mockup"
      description="The same light options on the Home layout: tracked monthly, goals, due soon and the trend."
      height={700}
    >
      {(ctx) => <Page ctx={ctx} />}
    </LightPlayground>
  );
}
