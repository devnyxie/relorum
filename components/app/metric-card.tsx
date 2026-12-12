import { cn } from "@/lib/utils";

// A detail page's headline numbers, Apple Health style: every card has the
// same anatomy - a tinted label with a time on the right, one big value, a
// muted line or two, an optional small chart - so sizes are decided once.

export function MetricCard({
  icon,
  label,
  color,
  time,
  chart,
  className,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  color: string;
  time?: React.ReactNode;
  chart?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-2 rounded-2xl bg-card p-4 ring-1 ring-foreground/8", className)}>
      <div className="flex w-full items-center gap-1.5 text-footnote font-semibold [&>svg]:size-3.5" style={{ color }}>
        {icon}
        {label}
        {time && <span className="ml-auto font-normal text-muted-foreground">{time}</span>}
      </div>
      <div className="flex w-full items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-0.5">{children}</div>
        {chart && <div className="shrink-0">{chart}</div>}
      </div>
    </section>
  );
}

export function MetricValue({
  children,
  unit,
  tone,
}: {
  children: React.ReactNode;
  unit?: React.ReactNode;
  tone?: "alert";
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-1">
      <span className={cn("text-title1 font-semibold tracking-tight", tone === "alert" ? "text-destructive" : "text-foreground")}>
        {children}
      </span>
      {unit && <span className="text-subhead font-medium text-muted-foreground">{unit}</span>}
    </div>
  );
}

export function MetricLine({ children }: { children: React.ReactNode }) {
  return <p className="text-footnote tabular-nums text-muted-foreground">{children}</p>;
}

// In place of a value when there's nothing to show yet.
export function MetricEmpty({ children }: { children: React.ReactNode }) {
  return <div className="py-1.5 text-subhead font-medium text-muted-foreground">{children}</div>;
}

// How far through something you are: a period, a stock unit.
export function MetricBar({
  percent,
  color,
  start,
  end,
}: {
  percent: number;
  color: string;
  start: string;
  end: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className="flex w-24 flex-col gap-1" aria-hidden>
      <div className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
        <div className="h-full rounded-full" style={{ width: `${clamped}%`, backgroundColor: color }} />
      </div>
      <div className="flex justify-between text-caption2 text-faint">
        <span>{start}</span>
        <span>{end}</span>
      </div>
    </div>
  );
}

// Twelve monthly values as thin bars; an empty month is a stub, so a gap
// reads as a gap.
export function MonthBars({ values, color }: { values: number[]; color: string }) {
  const max = Math.max(...values, 1);
  return (
    <div className="flex h-10 items-end gap-[3px]" aria-hidden>
      {values.map((v, m) => (
        <span
          key={m}
          className={cn("w-1.5 rounded-full", v === 0 && "bg-foreground/10")}
          style={{ height: v ? `${(v / max) * 100}%` : "3px", backgroundColor: v ? color : undefined }}
        />
      ))}
    </div>
  );
}
