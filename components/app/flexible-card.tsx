"use client";

import { cn } from "@/lib/utils";
import { GLASS } from "./glass";
import { AnimatedNumber } from "./animated-number";
import { ChevronRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { FlexibleSummary } from "@/lib/bank-api";

const cardStyle = { "--card-spacing": "1.5rem" } as React.CSSProperties;

// The whole card is the tap target for the details sheet - a phone has no
// hover, so nothing about how the number is made can hide behind one.
export function FlexibleCard({
  flexible,
  currency,
  onOpen,
}: {
  flexible: FlexibleSummary | null;
  currency: string;
  onOpen: () => void;
}) {
  if (flexible === null) {
    return (
      <Card style={cardStyle} className={cn("shadow-(--shadow-elevated)", GLASS)}>
        <CardContent className="flex flex-col gap-1">
          <Label />
          <span className="mt-1 text-footnote leading-relaxed text-muted-foreground">
            We need a couple more weeks of history to work this out.
          </span>
        </CardContent>
      </Card>
    );
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Flexible, show details"
      className="group rounded-xl text-left transition-transform active:scale-[0.99]"
    >
      <Card style={cardStyle} className={cn("h-full shadow-(--shadow-elevated)", GLASS)}>
        <CardContent className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <Label />
            <ChevronRight className="size-4 text-faint transition-transform group-hover:translate-x-0.5" />
          </div>
          <span className="mt-1 text-display font-semibold tracking-tight tabular-nums text-foreground">
            <AnimatedNumber value={parseFloat(flexible.ready_now)} currency={currency} />
          </span>
          <span className="text-caption text-muted-foreground">Yours to save without running short</span>
        </CardContent>
      </Card>
    </button>
  );
}

function Label() {
  return <span className="text-caption2 font-semibold uppercase tracking-wide text-faint">Flexible</span>;
}
