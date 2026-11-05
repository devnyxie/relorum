"use client";

import { AnimatedNumber } from "./animated-number";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FlexibleAllocationBar } from "./flexible-allocation-bar";
import { StatBarRow, StatCard } from "./stat-card";
import type { FlexibleStatus, FlexibleSummary } from "@/lib/bank-api";
import { shortDate } from "@/lib/domain";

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
          Tell us when you get paid, and see what you can move to savings without running short.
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
            <FlexibleAllocationBar flexible={flexible} className="h-1" />
          </StatBarRow>
        }
      >
        <span className="mt-1 text-display font-semibold tracking-tight tabular-nums text-foreground">
          <AnimatedNumber value={parseFloat(flexible.ready_now)} currency={currency} />
        </span>
        <span className="text-caption text-muted-foreground">
          {flexible.stale_since
            ? `As of ${shortDate(flexible.stale_since)}, your last bank update`
            : "Yours to save without running short"}
        </span>
      </StatCard>
    </button>
  );
}
