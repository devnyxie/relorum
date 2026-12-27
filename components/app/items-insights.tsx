"use client";

import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { InfoTooltip } from "@/components/ui/tooltip";

// iOS groups content with a distinct filled surface against the page
// background (Settings.app's row/card fill), not an outline on an
// otherwise-transparent box - a border-only card is a web/Windows
// convention. Card (components/ui/card.tsx) already gives exactly that:
// bg-card plus a barely-visible ring-1 ring-foreground/10 hairline, the
// same elevation step used everywhere else a grouped surface appears in
// this app (dialogs, popovers). ChartCard/StatTile now just apply that
// primitive with page-specific content instead of hand-rolling their own
// border+transparent box.
export function ChartCard({
  title,
  action,
  children,
  className,
}: {
  title: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        "relative overflow-visible hover:z-10 focus-within:z-10",
        className,
      )}
    >
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-caption2 font-medium uppercase tracking-widest text-faint">{title}</h3>
          {action}
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

export function StatTile({
  label,
  value,
  hint,
  delta,
  children,
}: {
  label: string;
  value: string;
  hint?: React.ReactNode;
  delta?: { value: string; positive: boolean };
  children?: React.ReactNode;
}) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-1">
        <span className="flex items-center gap-1 text-caption2 uppercase tracking-wide text-faint">
          {label}
          {hint && <InfoTooltip content={hint} />}
        </span>
        <span className="text-headline font-medium tabular-nums text-foreground">{value}</span>
        {delta && (
          <span
            className={`text-caption2 tabular-nums ${
              delta.positive ? "text-type-consumable" : "text-destructive"
            }`}
          >
            {delta.value}
          </span>
        )}
        {children}
      </CardContent>
    </Card>
  );
}
