"use client";

import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { CategoryDot } from "@/components/app/category-waffle";
import { compactAmount, formatShare } from "@/lib/chart-format";
import { projectedAmount, type CategoryTrend, type TrendSeries } from "@/lib/category-trend";
import { formatPrice } from "@/lib/domain";
import { cn } from "@/lib/utils";

// Candidates for the "Last 3 months" card. Delete the losers once one is
// picked.
export interface TrendWidgetProps {
  trend: CategoryTrend;
  currency: string;
}

// Older months fade so the eye lands on the latest one.
const MONTH_OPACITY = [0.35, 0.6, 1];
const monthOpacity = (i: number, count: number) => MONTH_OPACITY[MONTH_OPACITY.length - count + i] ?? 1;

function MixBar({ trend, monthIndex, className }: { trend: CategoryTrend; monthIndex: number; className?: string }) {
  return (
    <div className={cn("flex w-full gap-0.5 overflow-hidden rounded-full", className)}>
      {trend.series
        .filter((s) => s.amounts[monthIndex] > 0)
        .map((s) => (
          <div
            key={s.key}
            title={s.category}
            style={{ flexGrow: s.amounts[monthIndex], flexBasis: 0, minWidth: 3, backgroundColor: s.color }}
          />
        ))}
    </div>
  );
}

function Legend({ series }: { series: TrendSeries[] }) {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-caption text-muted-foreground">
      {series.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <CategoryDot color={s.color} />
          {s.category}
        </li>
      ))}
    </ul>
  );
}

function Change({ ratio, className }: { ratio: number | null; className?: string }) {
  if (ratio === null || !Number.isFinite(ratio)) return <span className={cn("text-faint", className)}>new</span>;
  const Icon = ratio >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 tabular-nums text-muted-foreground", className)}>
      <Icon className="size-3.5" aria-hidden />
      {formatShare(Math.abs(ratio))}
    </span>
  );
}

const ratioOf = (now: number, before: number) => (before > 0 ? now / before - 1 : null);

// 1. Three numbers, not a chart: each month's total, its change, its mix.
export function MonthTotalsWidget({ trend, currency }: TrendWidgetProps) {
  const { months, elapsed } = trend;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-3">
        {months.map((m, i) => {
          const prev = months[i - 1];
          return (
            <div key={m.month} className="flex min-w-0 flex-col gap-1">
              <span className="text-caption2 font-medium uppercase tracking-wide text-faint">
                {m.label}
                {m.current && " · so far"}
              </span>
              <span className="truncate text-title3 font-semibold tabular-nums text-foreground">
                {formatPrice(m.total, currency)}
              </span>
              <span className="text-caption">
                {prev ? (
                  <Change ratio={ratioOf(projectedAmount(m.total, m, elapsed), prev.total)} />
                ) : (
                  <span className="text-faint">–</span>
                )}
              </span>
              <MixBar trend={trend} monthIndex={i} className="mt-1 h-1.5" />
            </div>
          );
        })}
      </div>
      {months.at(-1)?.current && (
        <p className="text-caption text-faint">
          On pace for {formatPrice(projectedAmount(months.at(-1)!.total, months.at(-1)!, elapsed), currency)} this month.
        </p>
      )}
      <Legend series={trend.series} />
    </div>
  );
}

// 2. One 100% bar per month: how the mix shifted, not how much.
export function MixBarsWidget({ trend, currency }: TrendWidgetProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        {trend.months.map((m, i) => (
          <div key={m.month} className="flex items-center gap-3">
            <span className="w-9 shrink-0 text-footnote text-muted-foreground">{m.label}</span>
            <MixBar trend={trend} monthIndex={i} className="h-4 flex-1" />
            <span className="w-20 shrink-0 text-right text-footnote tabular-nums text-foreground">
              {compactAmount(m.total)}
            </span>
          </div>
        ))}
      </div>
      <Legend series={trend.series} />
      <p className="text-caption text-faint">Bars show each month&apos;s mix; totals in {currency} on the right.</p>
    </div>
  );
}

// 3. Each category with its three months as fading bars, one scale for all.
export function CategoryMonthBarsWidget({ trend, currency }: TrendWidgetProps) {
  const max = Math.max(...trend.series.flatMap((s) => s.amounts));
  return (
    <div className="flex flex-col gap-3">
      {trend.series.map((s) => (
        <div key={s.key} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 text-footnote">
            <span className="flex min-w-0 items-center gap-1.5 truncate text-foreground">
              <CategoryDot color={s.color} />
              {s.category}
            </span>
            <span className="tabular-nums text-muted-foreground">{formatPrice(s.amounts.at(-1) ?? 0, currency)}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            {s.amounts.map((amount, i) => (
              <div
                key={trend.months[i].month}
                className="h-1 rounded-full"
                style={{
                  width: `${Math.max(1, (amount / max) * 100)}%`,
                  backgroundColor: s.color,
                  opacity: monthOpacity(i, s.amounts.length),
                }}
              />
            ))}
          </div>
        </div>
      ))}
      <p className="text-caption text-faint">
        Faint to solid: {trend.months.map((m) => m.label).join(" → ")}.
      </p>
    </div>
  );
}

function Sparkline({ values, color, className }: { values: number[]; color: string; className?: string }) {
  const w = 64;
  const h = 20;
  const max = Math.max(...values, 1);
  const points = values.map((v, i) => [(i / Math.max(1, values.length - 1)) * (w - 4) + 2, h - 2 - (v / max) * (h - 4)]);
  const last = points.at(-1)!;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={className} aria-hidden>
      <polyline
        points={points.map((p) => p.join(",")).join(" ")}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last[0]} cy={last[1]} r={2.5} fill={color} />
    </svg>
  );
}

// 4. Stocks-app rows: name, sparkline, latest, change.
export function SparklineTableWidget({ trend, currency }: TrendWidgetProps) {
  const { months, elapsed } = trend;
  const latest = months.at(-1);
  return (
    <div className="flex flex-col divide-y divide-border/50">
      {trend.series.map((s) => {
        const now = s.amounts.at(-1) ?? 0;
        const before = s.amounts.at(-2) ?? 0;
        return (
          <div key={s.key} className="flex items-center gap-3 py-2 text-footnote">
            <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-foreground">
              <CategoryDot color={s.color} />
              {s.category}
            </span>
            <Sparkline values={s.amounts} color={s.color} className="h-5 w-16 shrink-0" />
            <span className="w-20 shrink-0 text-right tabular-nums text-foreground">{formatPrice(now, currency)}</span>
            <Change
              className="w-14 shrink-0 justify-end text-caption"
              ratio={latest ? ratioOf(projectedAmount(now, latest, elapsed), before) : null}
            />
          </div>
        );
      })}
    </div>
  );
}

// 5. Slope chart: one line per category across the months, named at the end.
export function SlopeWidget({ trend, currency }: TrendWidgetProps) {
  const width = 320;
  const height = 180;
  const pad = { top: 10, bottom: 22, left: 8, right: 112 };
  const max = Math.max(...trend.series.flatMap((s) => s.amounts), 1);
  const x = (i: number) => pad.left + (i / Math.max(1, trend.months.length - 1)) * (width - pad.left - pad.right);
  const y = (v: number) => pad.top + (1 - v / max) * (height - pad.top - pad.bottom);

  // Push end labels apart so neighbours never overlap.
  const ends = trend.series
    .map((s) => ({ s, y: y(s.amounts.at(-1) ?? 0) }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 12);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Spend by category per month">
      {trend.months.map((m, i) => (
        <g key={m.month}>
          <line x1={x(i)} x2={x(i)} y1={pad.top} y2={height - pad.bottom} className="stroke-border/50" />
          <text x={x(i)} y={height - 6} textAnchor="middle" className="fill-muted-foreground text-[10px]">
            {m.label}
          </text>
        </g>
      ))}
      {trend.series.map((s) => (
        <g key={s.key}>
          <polyline
            points={s.amounts.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          {s.amounts.map((v, i) => (
            <circle key={i} cx={x(i)} cy={y(v)} r={3} fill={s.color} className="stroke-card" strokeWidth={1.5} />
          ))}
        </g>
      ))}
      {ends.map(({ s, y: labelY }) => (
        <text key={s.key} x={width - pad.right + 8} y={labelY + 3.5} className="fill-foreground text-[10px]">
          {s.category.length > 14 ? `${s.category.slice(0, 13)}…` : s.category}
          <tspan className="fill-muted-foreground"> {compactAmount(s.amounts.at(-1) ?? 0)}</tspan>
        </text>
      ))}
      <title>{`Amounts in ${currency}`}</title>
    </svg>
  );
}

// 6. Heatmap: categories by months, darker is more.
export function HeatmapWidget({ trend }: TrendWidgetProps) {
  const max = Math.max(...trend.series.flatMap((s) => s.amounts), 1);
  return (
    <div
      className="grid items-center gap-1 text-footnote"
      style={{ gridTemplateColumns: `minmax(0,1fr) repeat(${trend.months.length}, minmax(3.5rem, 4.5rem))` }}
    >
      <span />
      {trend.months.map((m) => (
        <span key={m.month} className="text-center text-caption text-muted-foreground">
          {m.label}
        </span>
      ))}
      {trend.series.map((s) => (
        <div key={s.key} className="contents">
          <span className="flex min-w-0 items-center gap-1.5 truncate pr-2 text-foreground">
            <CategoryDot color={s.color} />
            {s.category}
          </span>
          {s.amounts.map((amount, i) => (
            <span key={i} className="relative flex h-8 items-center justify-center overflow-hidden rounded-md">
              <span
                className="absolute inset-0"
                style={{ backgroundColor: s.color, opacity: amount > 0 ? 0.12 + (amount / max) * 0.7 : 0.04 }}
              />
              <span className="relative text-caption tabular-nums text-foreground">
                {amount > 0 ? compactAmount(amount) : "–"}
              </span>
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

// 7. Month totals as bars; the running month shows where it's headed.
export function ProjectionWidget({ trend, currency }: TrendWidgetProps) {
  const { months, elapsed } = trend;
  const projected = months.map((m) => projectedAmount(m.total, m, elapsed));
  const finished = months.filter((m) => !m.current);
  const usual = finished.length ? finished.reduce((sum, m) => sum + m.total, 0) / finished.length : null;
  const scale = Math.max(...projected, usual ?? 0, 1);
  return (
    <div className="flex flex-col gap-4">
      <div className="relative flex flex-col gap-3">
        {months.map((m, i) => (
          <div key={m.month} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between text-footnote">
              <span className="text-muted-foreground">{m.label}</span>
              <span className="tabular-nums text-foreground">
                {formatPrice(m.total, currency)}
                {m.current && (
                  <span className="text-muted-foreground"> · on pace for {formatPrice(projected[i], currency)}</span>
                )}
              </span>
            </div>
            <div className="relative h-3 w-full rounded-full bg-muted">
              {m.current && (
                <div
                  className="absolute inset-y-0 left-0 rounded-full border border-dashed border-foreground/30"
                  style={{ width: `${(projected[i] / scale) * 100}%` }}
                />
              )}
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-foreground/80"
                style={{ width: `${(m.total / scale) * 100}%` }}
              />
              {usual !== null && (
                <span
                  className="absolute -inset-y-1 w-0.5 rounded-full bg-primary"
                  style={{ left: `calc(${(usual / scale) * 100}% - 1px)` }}
                />
              )}
            </div>
          </div>
        ))}
      </div>
      {usual !== null && (
        <p className="flex items-center gap-1.5 text-caption text-faint">
          <span className="h-3 w-0.5 rounded-full bg-primary" />
          Your usual month: {formatPrice(usual, currency)}
        </p>
      )}
    </div>
  );
}

// 8. Biggest movers: which categories are up or down against your usual.
export function MoversWidget({ trend, currency }: TrendWidgetProps) {
  const { months, elapsed } = trend;
  const latest = months.at(-1);
  if (!latest || months.length < 2) return <p className="text-footnote text-muted-foreground">Needs two months of history.</p>;
  const movers = trend.series
    .filter((s) => s.key !== "rest")
    .map((s) => {
      const previous = s.amounts.slice(0, -1);
      const usual = previous.reduce((a, b) => a + b, 0) / previous.length;
      const now = projectedAmount(s.amounts.at(-1) ?? 0, latest, elapsed);
      return { s, usual, now, diff: now - usual };
    })
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, 4);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-footnote text-muted-foreground">
        {latest.label}
        {latest.current ? " on its current pace" : ""}, against your {months.slice(0, -1).map((m) => m.label).join("–")}{" "}
        average.
      </p>
      {movers.map(({ s, usual, now, diff }) => {
        const Icon = diff >= 0 ? ArrowUpRight : ArrowDownRight;
        return (
          <div key={s.key} className="flex items-center gap-3 rounded-xl bg-foreground/5 px-3 py-2.5">
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-full"
              style={{ backgroundColor: `color-mix(in oklab, ${s.color} 22%, transparent)` }}
            >
              <Icon className="size-4 text-foreground" aria-hidden />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-footnote text-foreground">{s.category}</span>
              <span className="text-caption tabular-nums text-muted-foreground">
                {formatPrice(now, currency)} vs {formatPrice(usual, currency)}
              </span>
            </span>
            <span className="text-callout font-semibold tabular-nums text-foreground">
              {diff >= 0 ? "+" : "−"}
              {formatPrice(Math.abs(diff), currency)}
            </span>
          </div>
        );
      })}
      {latest.current && elapsed < 0.25 && (
        <p className="text-caption text-faint">Early in the month - these are rough.</p>
      )}
    </div>
  );
}

// 9. Small multiples: a tile per category with its own three bars.
export function SmallMultiplesWidget({ trend, currency }: TrendWidgetProps) {
  const { months, elapsed } = trend;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {trend.series.map((s) => {
        const projected = s.amounts.map((a, i) => projectedAmount(a, months[i], elapsed));
        const max = Math.max(...projected, 1);
        return (
          <div key={s.key} className="flex min-w-0 flex-col gap-2 rounded-xl bg-foreground/5 p-3">
            <span className="flex items-center gap-1.5 truncate text-caption text-muted-foreground">
              <CategoryDot color={s.color} />
              {s.category}
            </span>
            <span className="truncate text-callout font-semibold tabular-nums text-foreground">
              {formatPrice(s.amounts.at(-1) ?? 0, currency)}
            </span>
            <div className="flex h-10 items-end gap-1">
              {s.amounts.map((amount, i) => (
                <div key={months[i].month} className="relative flex h-full flex-1 flex-col justify-end">
                  {months[i].current && (
                    <div
                      className="absolute inset-x-0 bottom-0 rounded-sm border border-dashed"
                      style={{ height: `${(projected[i] / max) * 100}%`, borderColor: s.color }}
                    />
                  )}
                  <div
                    className="rounded-sm"
                    style={{ height: `${Math.max(4, (amount / max) * 100)}%`, backgroundColor: s.color }}
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-between text-caption2 text-faint">
              {months.map((m) => (
                <span key={m.month}>{m.label}</span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
