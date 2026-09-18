"use client";

import { InfoTooltip } from "@/components/ui/tooltip";

// The item-type/cadence/category breakdown charts that used to live here
// (ItemsChartsRow) were dropped along with the Items page's "Breakdown"
// tab - ChartCard/StatTile stay, they're shared with expenses-app.tsx's
// spend summary.

export function ChartCard({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-xl border border-border p-4 ${className ?? ""}`}>
      <h3 className="mb-3 text-[10px] font-medium uppercase tracking-widest text-faint">{title}</h3>
      {children}
    </div>
  );
}

export function StatTile({
  label,
  value,
  hint,
  delta,
}: {
  label: string;
  value: string;
  hint?: React.ReactNode;
  delta?: { value: string; positive: boolean };
}) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border p-3">
      <span className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-faint">
        {label}
        {hint && <InfoTooltip content={hint} />}
      </span>
      <span className="text-[18px] font-medium tabular-nums text-foreground">{value}</span>
      {delta && (
        <span
          className={`text-[11px] tabular-nums ${
            delta.positive ? "text-type-consumable" : "text-destructive"
          }`}
        >
          {delta.value}
        </span>
      )}
    </div>
  );
}
