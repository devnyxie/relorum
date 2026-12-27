"use client";

import { AnimatedNumber } from "./animated-number";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FlexibleBar } from "./flexible-bar";
import { StatBarRow, StatCard } from "./stat-card";
import type { FlexibleStatus, FlexibleSummary } from "@/lib/bank-api";
import { formatPrice, shortDate } from "@/lib/domain";
import { flexibleSum } from "@/lib/flexible-sum";

// The whole card is the tap target for the details sheet - a phone has no
// hover, so nothing about how the number is made can hide behind one.
export function FlexibleCard({
  flexible,
  status,
  currency,
  onOpen,
  onSetup,
}: {
  flexible: FlexibleSummary | null;
  status: FlexibleStatus;
  currency: string;
  onOpen: () => void;
  onSetup: () => void;
}) {
  if (status === "needs_setup") {
    return (
      <StatCard label="Flexible">
        <span className="mt-1 text-footnote leading-relaxed text-muted-foreground">
          Add when you get paid to see what you can move to savings without running short.
        </span>
        <Button size="sm" className="mt-3 self-start" onClick={onSetup}>
          Set up Flexible
        </Button>
      </StatCard>
    );
  }

  if (flexible === null) {
    return (
      <StatCard label="Flexible">
        <span className="mt-1 text-footnote leading-relaxed text-muted-foreground">
          A few more days of spending, and this works itself out.
        </span>
      </StatCard>
    );
  }

  const sum = flexibleSum(flexible);

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Flexible, show details"
      className="group rounded-xl text-left transition-transform active:scale-[0.99]"
    >
      <StatCard
        label="Flexible"
        accessory={<ChevronRight className="size-4 text-faint transition-transform group-hover:translate-x-0.5" />}
        footer={
          <StatBarRow>
            <FlexibleBar sum={sum} className="h-2" />
          </StatBarRow>
        }
      >
        <span className="mt-1 text-display font-semibold tracking-tight tabular-nums text-foreground">
          <AnimatedNumber value={parseFloat(flexible.ready_now)} currency={currency} />
        </span>
        <span className="text-caption text-muted-foreground">
          {flexible.stale_since ? (
            `As of ${shortDate(flexible.stale_since)}, your last bank update`
          ) : flexible.early_pay ? (
            "Pay came early. Tap to confirm"
          ) : sum.short > 0 ? (
            <>
              <span className="font-medium text-destructive">{formatPrice(sum.short, currency)} short</span> by{" "}
              {shortDate(flexible.low_date)}
            </>
          ) : (
            "Yours to save without running short"
          )}
        </span>
      </StatCard>
    </button>
  );
}
