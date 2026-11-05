"use client";

import { AnimatedNumber } from "./animated-number";
import { CushionEditor } from "./cushion-editor";
import { FlexibleAllocationBar } from "./flexible-allocation-bar";
import { DetailSheet } from "@/components/app/detail-sheet";
import { SheetToolbar, useScrolled } from "@/components/app/sheet-toolbar";
import type { FlexibleSummary } from "@/lib/bank-api";
import { Button } from "@/components/ui/button";
import { formatPrice, shortDate } from "@/lib/domain";

export function FlexibleSheet({
  open,
  flexible,
  currency,
  onClose,
  onCushionSaved,
  onEditPayday,
}: {
  open: boolean;
  flexible: FlexibleSummary;
  currency: string;
  onClose: () => void;
  onCushionSaved: () => Promise<void> | void;
  onEditPayday: () => void;
}) {
  const low = parseFloat(flexible.projected_low);
  const goals = parseFloat(flexible.goals_reserve);
  const cushion = parseFloat(flexible.cushion);
  const readyNow = parseFloat(flexible.ready_now);
  const monthlyExtra = flexible.monthly_extra === null ? null : parseFloat(flexible.monthly_extra);

  const { scrolled, onScroll } = useScrolled();
  const fullyHeldBack = readyNow === 0;

  return (
    <DetailSheet open={open} onOpenChange={(open) => !open && onClose()} title="Flexible">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto" onScroll={onScroll}>
        <SheetToolbar
          scrolled={scrolled}
          onClose={onClose}
          leading={<span className="pl-2 text-footnote text-muted-foreground">Flexible</span>}
        />
        <div className="mx-auto flex w-full max-w-xl flex-col gap-7 px-5 pb-8 pt-4 md:px-8">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-display font-semibold leading-tight tracking-tight tabular-nums text-foreground">
                <AnimatedNumber value={readyNow} currency={currency} delay={0.15} />
              </span>
              <p className="text-footnote leading-relaxed text-muted-foreground">
                Money you can move to a goal or savings without running short before your next payday.
              </p>
            </div>
          </div>

          <section className="flex flex-col gap-3">
            <h3 className="text-subhead font-semibold text-foreground">How we got here</h3>
            <p className="text-footnote leading-relaxed text-muted-foreground">
              {flexible.next_pay ? "Before your next pay" : "Over the next few weeks"}, your balance is expected to bottom
              out around <span className="font-medium text-foreground">{formatPrice(low, currency)}</span>, with room for
              a busier stretch than usual.
              {fullyHeldBack && " Everything is already set aside."}
            </p>
            <Working flexible={flexible} currency={currency} onEditPayday={onEditPayday} />
            <FlexibleAllocationBar flexible={flexible} className="h-3" />
            <div className="flex flex-col gap-2 text-footnote">
              {goals > 0 && (
                <LegendRow color="var(--goals)" label="Kept for your goals" value={formatPrice(goals, currency)} />
              )}
              <LegendRow color="var(--expected-spend)" label="Safety cushion" value={formatPrice(cushion, currency)} />
              <LegendRow color="var(--type-consumable)" label="Ready to move" value={formatPrice(readyNow, currency)} />
            </div>
          </section>

          {monthlyExtra !== null && (
            <section className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-subhead font-semibold text-foreground">Growth</h3>
                <span
                  className={`text-subhead font-semibold tabular-nums ${
                    monthlyExtra > 0 ? "text-type-consumable" : "text-muted-foreground"
                  }`}
                >
                  {monthlyExtra > 0 ? `about ${formatPrice(monthlyExtra, currency)} a month` : "None right now"}
                </span>
              </div>
              <p className="text-footnote leading-relaxed text-muted-foreground">
                {flexible.low_is_dropping
                  ? "Your balance's expected low is lower than a month ago."
                  : monthlyExtra > 0
                    ? `Your balance's expected low is ${formatPrice(monthlyExtra, currency)} higher than a month ago, so this amount should keep rising.`
                    : "Your balance's expected low is about the same as a month ago."}
              </p>
            </section>
          )}

          <CushionEditor flexible={flexible} currency={currency} onSaved={onCushionSaved} />
        </div>
      </div>
    </DetailSheet>
  );
}

// What the low is made of: when pay comes, the bills before it, and what
// everyday spending usually costs a day.
function Working({
  flexible,
  currency,
  onEditPayday,
}: {
  flexible: FlexibleSummary;
  currency: string;
  onEditPayday: () => void;
}) {
  const behind = daysFromToday(flexible.as_of);
  const payIn = flexible.next_pay ? daysFromToday(flexible.next_pay) : null;
  return (
    <>
      <dl className="flex flex-col divide-y divide-border/60 rounded-lg bg-muted/50 text-footnote *:px-3 *:py-2.5">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">Next pay</dt>
          <dd className="flex items-center gap-2 text-foreground">
            {flexible.next_pay
              ? `${weekdayDate(flexible.next_pay)}${payIn !== null && payIn > 0 ? ` · ${daysAway(payIn)}` : ""}`
              : "None due soon"}
            <Button size="xs" variant="ghost" onClick={onEditPayday}>
              Change
            </Button>
          </dd>
        </div>
        {flexible.bills_due.map((bill) => (
          <div key={`${bill.id}-${bill.due}`} className="flex items-center justify-between gap-3">
            <dt className="min-w-0 truncate text-muted-foreground">
              {bill.name || "Bill"} · {shortDate(bill.due)}
            </dt>
            <dd className="shrink-0 tabular-nums text-foreground">{formatPrice(parseFloat(bill.amount), currency)}</dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">Everyday spending</dt>
          <dd className="tabular-nums text-foreground">about {formatPrice(parseFloat(flexible.daily_rate), currency)} a day</dd>
        </div>
      </dl>
      {behind < -2 && (
        <p className="text-caption leading-relaxed text-muted-foreground">
          Based on your bank data up to {weekdayDate(flexible.as_of)}. Days since then are counted at your usual spending.
        </p>
      )}
    </>
  );
}

// Whole days from today to iso: negative in the past.
function daysFromToday(iso: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${iso}T00:00:00`).getTime() - today.getTime()) / 86_400_000);
}

function weekdayDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function daysAway(n: number): string {
  return n === 1 ? "tomorrow" : `in ${n} days`;
}

function LegendRow({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-2 text-muted-foreground">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
        {label}
      </span>
      <span className="font-medium tabular-nums text-foreground">{value}</span>
    </div>
  );
}
