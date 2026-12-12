"use client";

import { motion } from "motion/react";
import { CalendarClock, ChevronRight, Landmark, Plus, ReceiptText, Sparkles, TrendingUp, Wallet } from "lucide-react";
import { TYPE_META, fromISO } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CadenceMenu } from "./cadence-menu";
import {
  type MockApi,
  type MockItem,
  cadenceOf,
  dateLabel,
  daysUntil,
  isCancelled,
  latestPriceChange,
  money,
  paidThisYear,
  paidTotal,
  statusOf,
} from "./mock-item";

// The card system the Health-style concepts are built from. Every card has
// the same anatomy - a tinted label row, one big value, one muted line, an
// optional small chart - so type sizes are decided here, once.

const CARD = "rounded-2xl bg-card ring-1 ring-foreground/8";

// Health's metric card: tinted label and time, big value, a small chart;
// the whole card opens the metric's detail.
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
    <button
      type="button"
      className={cn(CARD, "flex flex-col gap-2 p-4 text-left transition-colors hover:bg-card/70", className)}
    >
      <div className="flex w-full items-center gap-1.5 text-footnote font-semibold [&>svg]:size-3.5" style={{ color }}>
        {icon}
        {label}
        <span className="ml-auto font-normal text-muted-foreground">{time}</span>
        <ChevronRight className="text-faint" />
      </div>
      <div className="flex w-full items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-0.5">{children}</div>
        {chart && <div className="shrink-0">{chart}</div>}
      </div>
    </button>
  );
}

function CardLabel({
  icon,
  label,
  color,
  trailing,
}: {
  icon: React.ReactNode;
  label: string;
  color: string;
  trailing?: React.ReactNode;
}) {
  return (
    <div className="flex w-full items-center gap-1.5 text-footnote font-semibold [&>svg]:size-3.5" style={{ color }}>
      {icon}
      {label}
      {trailing && <span className="ml-auto font-normal text-muted-foreground">{trailing}</span>}
    </div>
  );
}

export function MetricValue({ amount, unit }: { amount: string; unit?: string }) {
  return (
    <p className="flex items-baseline gap-1">
      <span className="text-title1 font-semibold tracking-tight text-foreground">{amount}</span>
      {unit && <span className="text-subhead font-medium text-muted-foreground">{unit}</span>}
    </p>
  );
}

export function MetricSub({ children }: { children: React.ReactNode }) {
  return <p className="text-footnote tabular-nums text-muted-foreground">{children}</p>;
}

export function NoData({ children }: { children: React.ReactNode }) {
  return <p className="py-1.5 text-subhead font-medium text-muted-foreground">{children}</p>;
}

// Price, next renewal, this year's spend, and a fourth card - a highlight
// unless the caller supplies its own.
export function ItemMetrics({ api, fourth }: { api: MockApi; fourth?: React.ReactNode }) {
  const { item } = api;
  const color = TYPE_META[item.type].colorVar;
  const cadence = cadenceOf(item);
  const status = statusOf(item);
  const change = latestPriceChange(item);
  const due = item.status.kind === "ending" ? item.status.endsOn : item.nextDue;
  const dueColor = status.tone === "overdue" ? "var(--destructive)" : color;
  const last = item.payments[0];

  return (
    <div className="grid gap-3 @3xl:grid-cols-2">
      <MetricCard icon={<Wallet />} label="Price" color={color} time={cadence.word}>
        <MetricValue amount={money(item.price, item.currency)} unit={`/ ${cadence.unit}`} />
        {cadence.per && (
          <MetricSub>
            {cadence.per.unit === "mo" && "≈ "}
            {money(cadence.per.amount, item.currency)} / {cadence.per.unit}
          </MetricSub>
        )}
      </MetricCard>

      <MetricCard
        icon={<CalendarClock />}
        label={item.status.kind === "ending" ? "Ends" : "Next renewal"}
        color={dueColor}
        time={due ? dateLabel(due) : undefined}
        chart={due && <CycleBar item={item} color={dueColor} />}
      >
        {due ? (
          <MetricValue amount={String(Math.abs(daysUntil(due)))} unit={daysUntil(due) < 0 ? "days overdue" : "days"} />
        ) : (
          <NoData>Nothing more expected</NoData>
        )}
        {item.estimated && <MetricSub>Estimated until the first payment</MetricSub>}
      </MetricCard>

      <MetricCard
        icon={<TrendingUp />}
        label="Spent this year"
        color={color}
        time={last ? `Last ${dateLabel(last.date)}` : undefined}
        chart={item.payments.length > 0 && <MonthBars item={item} color={color} />}
      >
        {item.payments.length ? <MetricValue amount={money(paidThisYear(item), item.currency)} /> : <NoData>No payments yet</NoData>}
      </MetricCard>

      {fourth ?? (
        <MetricCard icon={<Sparkles />} label="Highlight" color={color}>
          <p className={cn("text-callout", item.payments.length ? "text-foreground" : "text-muted-foreground")}>
            {change ? (
              <>
                The price went {change.to > change.from ? "up" : "down"} from{" "}
                <span className="tabular-nums">{money(change.from, item.currency)}</span> to{" "}
                <span className="font-semibold tabular-nums">{money(change.to, item.currency)}</span> on {dateLabel(change.date)}.
              </>
            ) : item.payments.length ? (
              <>
                Same price for all {item.payments.length} payments since {dateLabel(item.payments.at(-1)!.date)}.
              </>
            ) : (
              "After a few payments this points out price changes and missed renewals."
            )}
          </p>
        </MetricCard>
      )}
    </div>
  );
}

// Payment history as a card of its own: total, a bar per payment so price
// changes show, then the latest few rows.
export function PaymentsCard({ api, limit = 5 }: { api: MockApi; limit?: number }) {
  const { item } = api;
  const color = TYPE_META[item.type].colorVar;
  const canLog = !isCancelled(item) && item.source.kind === "manual";
  const shown = item.payments.slice(0, limit);

  if (item.payments.length === 0) {
    return (
      <section className={cn(CARD, "flex flex-col gap-2 p-4")}>
        <CardLabel icon={<ReceiptText />} label="Payments" color={color} />
        <div className="flex flex-col items-center gap-2 py-6 text-center">
          <GhostBars color={color} />
          <p className="text-callout font-medium text-foreground">No payments yet</p>
          <p className="max-w-64 text-footnote text-muted-foreground">
            Each payment becomes a bar here, so a price change stands out.
          </p>
          {canLog && (
            <Button size="sm" variant="outline" className="mt-2" onClick={api.logPayment}>
              <Plus />
              Log first payment
            </Button>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className={cn(CARD, "flex flex-col")}>
      <div className="flex flex-col gap-2 p-4 pb-3">
        <CardLabel
          icon={<ReceiptText />}
          label="Payments"
          color={color}
          trailing={`${item.payments.length} since ${dateLabel(item.payments.at(-1)!.date)}`}
        />
        <MetricValue amount={money(paidTotal(item), item.currency)} unit="in total" />
        <PriceBars item={item} color={color} />
      </div>
      <ul className="flex flex-col border-t border-border">
        {shown.map((p, i) => {
          const prev = item.payments[i + 1];
          const delta = prev ? p.amount - prev.amount : 0;
          return (
            <li key={p.id} className="flex min-h-11 items-center gap-3 border-b border-border px-4 last:border-b-0">
              <span className="flex-1 text-callout text-foreground">{dateLabel(p.date)}</span>
              {delta !== 0 && (
                <span className="rounded-full bg-muted px-2 py-0.5 text-caption tabular-nums text-muted-foreground">
                  {delta > 0 ? "+" : "−"}
                  {money(Math.abs(delta), item.currency)}
                </span>
              )}
              {p.fromBank && <Landmark className="size-3.5 text-faint" aria-label="From your bank" />}
              <span className="w-20 text-right text-callout tabular-nums text-foreground">{money(p.amount, item.currency)}</span>
            </li>
          );
        })}
      </ul>
      {item.payments.length > limit && (
        <button
          type="button"
          className="flex min-h-11 items-center justify-between border-t border-border px-4 text-callout text-accent transition-colors hover:bg-muted/40"
        >
          Show all {item.payments.length} payments
          <ChevronRight className="size-4 text-faint" />
        </button>
      )}
    </section>
  );
}

// Settings as small tiles: label, the current value, one action.
// `withStatus` is off where Cancel already sits in the quick actions.
export function OptionTiles({
  api,
  withStatus = true,
  notesId,
  stacked = false,
}: {
  api: MockApi;
  withStatus?: boolean;
  notesId?: string;
  // One column, for a side rail.
  stacked?: boolean;
}) {
  const { item } = api;
  const cancelled = isCancelled(item);
  return (
    <div className={cn("grid gap-3", stacked ? "grid-cols-1" : "grid-cols-2")}>
      <OptionTile label="Repeats">
        <CadenceMenu api={api} className="text-headline font-semibold" align="start" />
        <p className="text-footnote text-muted-foreground">Next date follows</p>
      </OptionTile>
      <OptionTile label="Paid from">
        <p className="truncate text-headline font-semibold text-foreground">
          {item.source.kind === "bank" ? item.source.account : "Manual"}
        </p>
        {item.source.kind === "bank" ? (
          <p className="truncate text-footnote text-muted-foreground">{item.source.merchant}</p>
        ) : (
          <button type="button" className="self-start text-left text-footnote font-medium text-accent">
            Link a bank payment
          </button>
        )}
      </OptionTile>
      <OptionTile label="Calendar">
        <p className="text-headline font-semibold text-foreground">Automatic</p>
        <p className="text-footnote text-muted-foreground">Shows on Due soon</p>
      </OptionTile>
      {withStatus ? (
        <OptionTile label="Subscription">
          <p className="text-headline font-semibold text-foreground">{cancelled ? "Cancelled" : "Active"}</p>
          <button
            type="button"
            onClick={cancelled ? api.resume : api.cancel}
            className="self-start text-footnote font-medium text-accent"
          >
            {cancelled ? "Resubscribe" : "I cancelled it"}
          </button>
        </OptionTile>
      ) : (
        <OptionTile label="Tracking since">
          <p className="text-headline font-semibold text-foreground">{dateLabel(item.startedOn)}</p>
          <p className="text-footnote text-muted-foreground">{item.tags.length ? item.tags.join(", ") : "No tags"}</p>
        </OptionTile>
      )}
      <OptionTile label="Notes" className={stacked ? undefined : "col-span-2"}>
        <textarea
          id={notesId}
          value={item.notes}
          onChange={(e) => api.setNotes(e.target.value)}
          placeholder="Plan, login, how to cancel…"
          rows={2}
          className="w-full resize-none bg-transparent text-callout text-foreground placeholder:text-faint focus:outline-none"
        />
      </OptionTile>
    </div>
  );
}

function OptionTile({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn(CARD, "flex min-h-24 min-w-0 flex-col gap-1 p-4", className)}>
      <h3 className="mb-1 text-footnote font-medium text-muted-foreground">{label}</h3>
      {children}
    </section>
  );
}

// This year by month, so a missed month is a gap.
export function MonthBars({ item, color }: { item: MockItem; color: string }) {
  const year = new Date().getFullYear();
  const byMonth = Array.from({ length: 12 }, () => 0);
  for (const p of item.payments) {
    const d = fromISO(p.date);
    if (d.getFullYear() === year) byMonth[d.getMonth()] += p.amount;
  }
  const max = Math.max(...byMonth, 1);
  return (
    <div className="flex h-10 items-end gap-[3px]" aria-hidden>
      {byMonth.map((v, m) => (
        <span
          key={m}
          className={cn("w-1.5 rounded-full", v === 0 && "bg-foreground/10")}
          style={{ height: v ? `${(v / max) * 100}%` : "3px", backgroundColor: v ? color : undefined }}
        />
      ))}
    </div>
  );
}

// How much of the current cycle has gone by.
export function CycleBar({ item, color }: { item: MockItem; color: string }) {
  const due = item.status.kind === "ending" ? item.status.endsOn : item.nextDue;
  if (!due) return null;
  const done = Math.min(1, Math.max(0, 1 - daysUntil(due) / item.intervalDays));
  return (
    <div className="flex w-24 flex-col gap-1" aria-hidden>
      <div className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
        <div className="h-full rounded-full" style={{ width: `${done * 100}%`, backgroundColor: color }} />
      </div>
      <div className="flex justify-between text-caption2 text-faint">
        <span>Paid</span>
        <span>Due</span>
      </div>
    </div>
  );
}

// One bar per payment, oldest first, scaled from zero so equal prices look
// equal and a raise is a step.
export function PriceBars({ item, color }: { item: MockItem; color: string }) {
  const bars = item.payments.slice(0, 12).reverse();
  const max = Math.max(...bars.map((b) => b.amount));
  return (
    <div className="my-2 flex h-14 items-end gap-1">
      {bars.map((b, i) => (
        <motion.span
          key={b.id}
          title={`${dateLabel(b.date)} · ${money(b.amount, item.currency)}`}
          className="flex-1 rounded-sm"
          style={{ backgroundColor: color, originY: 1, height: `${(b.amount / max) * 100}%` }}
          initial={{ scaleY: 0 }}
          animate={{ scaleY: 1 }}
          transition={{ delay: i * 0.03, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        />
      ))}
    </div>
  );
}

export function GhostBars({ color }: { color: string }) {
  return (
    <div className="mb-2 flex h-10 items-end gap-1" aria-hidden>
      {[50, 70, 60, 85, 75].map((h, i) => (
        <span key={i} className="w-3 rounded-sm border border-dashed opacity-50" style={{ height: `${h}%`, borderColor: color }} />
      ))}
    </div>
  );
}
