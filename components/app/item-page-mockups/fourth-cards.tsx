"use client";

import { CalendarDays, ChartLine, PieChart, ReceiptText, Target } from "lucide-react";
import { TYPE_META, fromISO } from "@/lib/domain";
import { MetricCard, MetricSub, MetricValue, NoData } from "./metric-cards";
import {
  type MockItem,
  RECURRING_MONTHLY_TOTAL,
  dateLabel,
  daysUntil,
  money,
  paidThisYear,
  paidTotal,
  yearlyCost,
} from "./mock-item";

// Five candidates for the metric grid's fourth card, each a number the
// other three don't already give.

type Card = { id: string; label: string; Component: (props: { item: MockItem }) => React.ReactNode };

export const FOURTH_CARDS: Card[] = [
  { id: "paid", label: "Paid so far", Component: PaidSoFar },
  { id: "trend", label: "Price trend", Component: PriceTrend },
  { id: "year", label: "This year", Component: ThisYear },
  { id: "share", label: "Share of recurring", Component: ShareOfRecurring },
  { id: "day", label: "Billing day", Component: BillingDay },
];

const tint = (item: MockItem) => TYPE_META[item.type].colorVar;
const oldest = (item: MockItem) => item.payments.at(-1);

// Lifetime total, with a tick per payment.
function PaidSoFar({ item }: { item: MockItem }) {
  const first = oldest(item);
  const bars = item.payments.slice(0, 12).reverse();
  const max = Math.max(...bars.map((b) => b.amount), 1);
  return (
    <MetricCard
      icon={<ReceiptText />}
      label="Paid so far"
      color={tint(item)}
      time={first && `Since ${dateLabel(first.date)}`}
      chart={
        bars.length > 0 && (
          <div className="flex h-10 items-end gap-[3px]" aria-hidden>
            {bars.map((b) => (
              <span key={b.id} className="w-1.5 rounded-full" style={{ height: `${(b.amount / max) * 100}%`, backgroundColor: tint(item) }} />
            ))}
          </div>
        )
      }
    >
      {first ? (
        <>
          <MetricValue amount={money(paidTotal(item), item.currency)} />
          <MetricSub>{item.payments.length} payments</MetricSub>
        </>
      ) : (
        <NoData>Nothing paid yet</NoData>
      )}
    </MetricCard>
  );
}

// How far the price has moved since the first payment, as a step line.
function PriceTrend({ item }: { item: MockItem }) {
  const first = oldest(item);
  const amounts = item.payments.map((p) => p.amount).reverse();
  const change = first ? ((item.price - first.amount) / first.amount) * 100 : 0;
  return (
    <MetricCard
      icon={<ChartLine />}
      label="Price trend"
      color={tint(item)}
      time={first && `Since ${dateLabel(first.date)}`}
      chart={amounts.length > 1 && <StepLine values={amounts} color={tint(item)} />}
    >
      {!first ? (
        <NoData>Needs a few payments</NoData>
      ) : Math.abs(change) < 0.05 ? (
        <>
          <MetricValue amount="Steady" />
          <MetricSub>Same price for {item.payments.length} payments</MetricSub>
        </>
      ) : (
        <>
          <MetricValue amount={`${change > 0 ? "+" : "−"}${Math.abs(change).toFixed(1)}%`} />
          <MetricSub>
            {money(first.amount, item.currency)} → {money(item.price, item.currency)}
          </MetricSub>
        </>
      )}
    </MetricCard>
  );
}

// This calendar year: paid so far plus the renewals still expected.
function ThisYear({ item }: { item: MockItem }) {
  const paid = paidThisYear(item);
  const yearEnd = `${new Date().getFullYear()}-12-31`;
  let upcoming = 0;
  if (item.status.kind === "active" && item.nextDue) {
    for (let d = daysUntil(item.nextDue), left = daysUntil(yearEnd); d <= left; d += item.intervalDays) upcoming++;
  }
  const toCome = upcoming * item.price;
  const total = paid + toCome;
  return (
    <MetricCard
      icon={<CalendarDays />}
      label={`${new Date().getFullYear()} total`}
      color={tint(item)}
      time={upcoming > 0 ? `${upcoming} more to come` : undefined}
      chart={
        total > 0 && (
          <div className="flex w-24 flex-col gap-1" aria-hidden>
            <div className="flex h-1.5 overflow-hidden rounded-full bg-foreground/10">
              <div className="h-full" style={{ width: `${(paid / total) * 100}%`, backgroundColor: tint(item) }} />
            </div>
            <div className="flex justify-between text-caption2 text-faint">
              <span>Paid</span>
              <span>Left</span>
            </div>
          </div>
        )
      }
    >
      {total > 0 ? (
        <>
          <MetricValue amount={money(total, item.currency)} />
          <MetricSub>
            {toCome > 0 ? `${money(paid, item.currency)} paid · ${money(toCome, item.currency)} to come` : "All paid for the year"}
          </MetricSub>
        </>
      ) : (
        <NoData>Nothing this year</NoData>
      )}
    </MetricCard>
  );
}

// How much of the monthly recurring total this one item is.
function ShareOfRecurring({ item }: { item: MockItem }) {
  const monthly = yearlyCost(item) / 12;
  const share = item.status.kind === "active" ? (monthly / RECURRING_MONTHLY_TOTAL) * 100 : 0;
  return (
    <MetricCard
      icon={<PieChart />}
      label="Share of recurring"
      color={tint(item)}
      chart={item.status.kind === "active" && <Ring percent={share} color={tint(item)} />}
    >
      {item.status.kind === "active" ? (
        <>
          <MetricValue amount={`${share.toFixed(share < 10 ? 1 : 0)}%`} />
          <MetricSub>of {money(RECURRING_MONTHLY_TOTAL, item.currency)} a month in bills and subscriptions</MetricSub>
        </>
      ) : (
        <NoData>Not counted once cancelled</NoData>
      )}
    </MetricCard>
  );
}

// When in the month (or year) it's usually charged, and how reliably.
function BillingDay({ item }: { item: MockItem }) {
  const days = item.payments.map((p) => fromISO(p.date).getDate()).sort((a, b) => a - b);
  const typical = days[Math.floor(days.length / 2)];
  const yearly = item.intervalDays >= 365;
  const onTime = item.payments.filter((p, i) => {
    const prev = item.payments[i + 1];
    if (!prev) return false;
    const gap = Math.round((fromISO(p.date).getTime() - fromISO(prev.date).getTime()) / 86_400_000);
    return Math.abs(gap - item.intervalDays) <= 3;
  }).length;
  const gaps = Math.max(0, item.payments.length - 1);

  return (
    <MetricCard
      icon={<Target />}
      label="Billing day"
      color={tint(item)}
      chart={!yearly && days.length > 0 && <DayDots days={days} color={tint(item)} />}
    >
      {days.length === 0 ? (
        <NoData>Learned after a few payments</NoData>
      ) : (
        <>
          <MetricValue amount={yearly ? dateLabel(item.payments[0].date).split(",")[0] : `${ordinal(typical)}`} unit={yearly ? "each year" : "of the month"} />
          <MetricSub>{gaps > 0 ? `${onTime} of ${gaps} ${gaps === 1 ? "renewal" : "renewals"} on schedule` : "One payment so far"}</MetricSub>
        </>
      )}
    </MetricCard>
  );
}

function ordinal(n: number) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

function StepLine({ values, color }: { values: number[]; color: string }) {
  const w = 96;
  const h = 40;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const y = (v: number) => (max === min ? h / 2 : h - 4 - ((v - min) / (max - min)) * (h - 8));
  // Each payment holds its price for an equal slice of the width.
  const slot = w / values.length;
  const d = `M0 ${y(values[0])} H${slot} ` + values.slice(1).map((v, i) => `V${y(v)} H${(i + 2) * slot}`).join(" ");
  return (
    <svg width={w} height={h} aria-hidden>
      <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
    </svg>
  );
}

function Ring({ percent, color }: { percent: number; color: string }) {
  const r = 16;
  const c = 2 * Math.PI * r;
  return (
    <svg width={40} height={40} className="-rotate-90" aria-hidden>
      <circle cx={20} cy={20} r={r} fill="none" strokeWidth={5} className="stroke-foreground/10" />
      <circle cx={20} cy={20} r={r} fill="none" strokeWidth={5} stroke={color} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, percent) / 100)} />
    </svg>
  );
}

// Each payment's day of the month on a 1-31 line.
function DayDots({ days, color }: { days: number[]; color: string }) {
  return (
    <div className="relative h-10 w-24" aria-hidden>
      <span className="absolute top-1/2 h-px w-full bg-foreground/15" />
      {days.map((d, i) => (
        <span
          key={i}
          className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-70"
          style={{ left: `${((d - 1) / 30) * 100}%`, backgroundColor: color }}
        />
      ))}
      <span className="absolute bottom-0 left-0 text-caption2 text-faint">1</span>
      <span className="absolute right-0 bottom-0 text-caption2 text-faint">31</span>
    </div>
  );
}
