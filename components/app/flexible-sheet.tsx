"use client";

import { AnimatedNumber } from "./animated-number";
import { CushionEditor } from "./cushion-editor";
import { FlexibleAllocationBar } from "./flexible-allocation-bar";
import { DetailSheet } from "@/components/app/detail-sheet";
import { SheetToolbar, useScrolled } from "@/components/app/sheet-toolbar";
import type { FlexibleSummary } from "@/lib/bank-api";
import { formatPrice } from "@/lib/domain";

export function FlexibleSheet({
  open,
  flexible,
  currency,
  onClose,
  onCushionSaved,
}: {
  open: boolean;
  flexible: FlexibleSummary;
  currency: string;
  onClose: () => void;
  onCushionSaved: () => Promise<void> | void;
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
              If a typical recent month happens again, your balance bottoms out around{" "}
              <span className="font-medium text-foreground">{formatPrice(low, currency)}</span> before payday.
              {fullyHeldBack && " Everything is already set aside."}
            </p>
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
