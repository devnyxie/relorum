"use client";

import { ChevronRight, PiggyBank, TrendingDown, Wallet, type LucideIcon } from "lucide-react";
import { formatPrice } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { BLUE, GREEN, LightPlayground, LitCard, LitIcon, LitNumber, PINK, type LightContext } from "./light-playground";

interface WidgetProps {
  label: string;
  value: string;
  note: string;
  color: string;
  icon: LucideIcon;
  level: number;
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
const label = "text-caption2 font-medium uppercase tracking-widest text-faint";

function Page({ ctx }: { ctx: LightContext }) {
  return (
    <>
      <div className="flex shrink-0 items-center justify-between border-b border-border bg-surface/60 px-5 py-3 backdrop-blur-xl">
        <span className="text-headline font-medium tracking-tight text-foreground">Expenses</span>
        <span className="rounded-md border border-border px-2.5 py-1 text-caption text-foreground">Re-categorize</span>
      </div>

      <div className="flex flex-col gap-3 p-5">
        <div className="grid grid-cols-3 gap-3">
          {WIDGETS.map((w) => (
            <LitCard key={w.label} ctx={ctx} color={w.color} level={w.level}>
              <div className="flex flex-col gap-1 p-4">
                <span className="flex items-center justify-between text-caption2 font-semibold uppercase tracking-wide text-faint">
                  <span className="flex items-center gap-2">
                    {ctx.within && ctx.style === 5 && <LitIcon ctx={ctx} icon={w.icon} color={w.color} />}
                    {w.label}
                  </span>
                  <ChevronRight className="size-3.5" aria-hidden />
                </span>
                <span className="text-title1 font-semibold tracking-tight tabular-nums text-foreground">
                  <LitNumber ctx={ctx} color={w.color}>
                    {w.value}
                  </LitNumber>
                </span>
                <span className="text-caption text-muted-foreground">{w.note}</span>
              </div>
            </LitCard>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <LitCard ctx={ctx} color={BLUE} level={0.4}>
            <div className="p-4">
              <span className={label}>By category</span>
              <div className="mt-3 flex flex-col gap-2">
                {[["Shopping", 82], ["Groceries", 61], ["Dining", 34]].map(([name, v]) => (
                  <div key={name} className="flex items-center gap-2 text-caption text-muted-foreground">
                    <span className="w-16 shrink-0">{name}</span>
                    <span className="h-2 rounded-full bg-foreground/30" style={{ width: `${v}%` }} />
                  </div>
                ))}
              </div>
            </div>
          </LitCard>
          <LitCard ctx={ctx} color={GREEN} level={0.4}>
            <div className="p-4">
              <span className={label}>Last 6 months</span>
              <div className="mt-3 flex h-16 items-end gap-2">
                {BARS.map((h, i) => (
                  <span key={i} className="flex-1 rounded-t bg-foreground/30" style={{ height: `${h}%` }} />
                ))}
              </div>
            </div>
          </LitCard>
        </div>

        <LitCard ctx={ctx} color={BLUE} level={0.3}>
          <div className="px-4 py-3">
            <span className={label}>All transactions</span>
            <div className="mt-2 flex flex-col divide-y divide-border/50">
              {ROWS.map(([date, name, category, amount]) => (
                <div key={name} className="grid grid-cols-[4rem_1fr_7rem_5rem] items-center py-1.5 text-footnote">
                  <span className="text-muted-foreground">{date}</span>
                  <span className="text-foreground">{name}</span>
                  <span className="text-caption text-muted-foreground">{category}</span>
                  <span className={cn("text-right tabular-nums", amount.startsWith("+") ? "text-type-consumable" : "text-foreground")}>
                    {amount}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </LitCard>
      </div>
    </>
  );
}

export function ExpensesPageMockup() {
  return (
    <LightPlayground
      title="Expenses page mockup"
      description="The whole page with light behind the widgets, inside each widget, or both. Pick a combination to compare."
      height={640}
    >
      {(ctx) => <Page ctx={ctx} />}
    </LightPlayground>
  );
}
