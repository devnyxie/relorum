"use client";

import { CalendarClock, Package, Wallet } from "lucide-react";
import {
  type Item,
  TYPE_META,
  dueStatus,
  formatPrice,
  fromISO,
  hasStockRange,
  isBankFed,
  isOutOfStock,
  isSpendEvent,
  isStockType,
  lastSpend,
  openEnding,
  shortDate,
  withYear,
  stockDaysLeft,
  stockPercent,
  stockPhase,
  usesQuantityStock,
} from "@/lib/domain";
import { priceUnit, timesPerMonth } from "@/lib/interval";
import { cn } from "@/lib/utils";
import { ApproxPrimary } from "./approx-primary";
import { AutosaveText } from "./autosave-field";
import { type EditPayload, buildEditPayload } from "./item-edit-payload";
import { MetricBar, MetricCard, MetricEmpty, MetricLine, MetricValue, MonthBars } from "./metric-card";

// The item's two headline cards: money (what it costs, and what it has cost
// this year) and time (when it's next due, how long the stock lasts, or when
// a cancelled one ends).
export function ItemMetrics({ item, onEdit }: { item: Item; onEdit: (input: EditPayload) => Promise<void> }) {
  return (
    <div className="grid gap-3 @3xl:grid-cols-2">
      <MoneyCard item={item} onEdit={onEdit} />
      <TimeCard item={item} />
    </div>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function spendByMonthThisYear(item: Item): number[] {
  const year = new Date().getFullYear();
  const months = Array.from({ length: 12 }, () => 0);
  for (const e of item.history) {
    const d = fromISO(e.date);
    if (d.getFullYear() === year && isSpendEvent(e, item.currency)) months[d.getMonth()] += e.price!;
  }
  return months;
}

// The bank sets a followed item's price, and a shop's spend is an average,
// so only a manual price is edited in place.
function editablePrice(item: Item) {
  return !isBankFed(item) && item.monthlySpend == null;
}

function MoneyCard({ item, onEdit }: { item: Item; onEdit: (input: EditPayload) => Promise<void> }) {
  const color = TYPE_META[item.type].colorVar;
  const months = spendByMonthThisYear(item);
  const thisYear = months.reduce((a, b) => a + b, 0);
  const shop = item.monthlySpend != null;
  const amount = shop ? item.monthlySpend! : item.price;
  // What the big number shows: the price, or else the last amount paid.
  const shown = amount ?? lastSpend(item)?.price;
  const unit = shop ? "/ mo" : isStockType(item) ? "each" : `/ ${priceUnit(item.avgIntervalDays)}`;
  // The same money on the other scale - a year for short cycles, a month for
  // long ones - while it's still being paid.
  const other =
    amount != null && !shop && !isStockType(item) && item.lifecycle === "active"
      ? item.avgIntervalDays < 300
        ? `${formatPrice(amount * timesPerMonth(item.avgIntervalDays) * 12, item.currency)} a year`
        : `≈ ${formatPrice(amount * timesPerMonth(item.avgIntervalDays), item.currency)} a month`
      : null;

  return (
    <MetricCard
      icon={<Wallet />}
      label={shop ? "Spending" : "Price"}
      color={color}
      chart={thisYear > 0 && <MonthBars values={months} color={color} />}
    >
      <MoneyValue item={item} amount={amount} unit={unit} onEdit={onEdit} />
      {shop && <MetricLine>A month on average</MetricLine>}
      {other && <MetricLine>{other}</MetricLine>}
      {shown != null && <ApproxPrimary amount={shown} currency={item.currency} rate={item.primaryRate} className="text-footnote" />}
      <MetricLine>
        {thisYear > 0 ? `${formatPrice(thisYear, item.currency)} paid in ${new Date().getFullYear()}` : "Nothing paid this year"}
      </MetricLine>
    </MetricCard>
  );
}

// The big number: the price (edited in place when it's yours to set), or,
// with no price but payments on record, the last one paid - so an item
// never says "Add a price" above a history full of prices.
function MoneyValue({
  item,
  amount,
  unit,
  onEdit,
}: {
  item: Item;
  amount: number | undefined;
  unit: string;
  onEdit: (input: EditPayload) => Promise<void>;
}) {
  const editable = editablePrice(item);
  const last = lastSpend(item);

  if (editable && item.price != null) {
    return (
      <MetricValue unit={unit}>
        {/* mr-0: the outline ends before the unit instead of under it. */}
        <PriceField item={item} onEdit={onEdit} className="mr-0" />
      </MetricValue>
    );
  }
  if (!editable && amount != null) return <MetricValue unit={unit}>{formatPrice(amount, item.currency)}</MetricValue>;
  if (last) {
    return (
      <>
        <MetricValue unit="last paid">{formatPrice(last.price, last.currency)}</MetricValue>
        {editable && (
          <div className="text-footnote">
            <PriceField item={item} onEdit={onEdit} emptyLabel="Set a price" />
          </div>
        )}
      </>
    );
  }
  return <MetricEmpty>{editable ? <PriceField item={item} onEdit={onEdit} /> : "No price yet"}</MetricEmpty>;
}

function PriceField({
  item,
  onEdit,
  emptyLabel = "Add a price",
  className,
}: {
  item: Item;
  onEdit: (input: EditPayload) => Promise<void>;
  emptyLabel?: string;
  className?: string;
}) {
  const required = item.type === "subscription" || item.type === "obligation";
  return (
    <AutosaveText
      value={item.price != null ? String(item.price) : ""}
      format={(price) => formatPrice(Number(price), item.currency)}
      numeric="decimal"
      emptyLabel={emptyLabel}
      parse={(raw) => {
        const trimmed = raw.trim();
        if (trimmed === "") return required ? null : "";
        const parsed = Number(trimmed);
        return Number.isNaN(parsed) || parsed < 0 ? null : trimmed;
      }}
      onSave={(price) => onEdit(buildEditPayload(item, { price: price === "" ? undefined : Number(price) }))}
      ariaLabel="Price"
      appearance="plain"
      className={cn("tabular-nums", className)}
    />
  );
}

function TimeCard({ item }: { item: Item }) {
  const color = TYPE_META[item.type].colorVar;
  const end = openEnding(item);

  if (end && (item.lifecycle === "ending" || item.lifecycle === "ended")) {
    const ending = item.lifecycle === "ending";
    const left = dueStatus({ predictedNext: end.endsOn, avgIntervalDays: item.avgIntervalDays });
    return (
      <MetricCard icon={<CalendarClock />} label={ending ? "Ends" : "Ended"} color="var(--muted-foreground)" time={withYear(end.endsOn)}>
        {ending && left ? (
          <MetricValue unit={Math.max(0, left.days) === 1 ? "day left" : "days left"}>{Math.max(0, left.days)}</MetricValue>
        ) : (
          <MetricValue>{withYear(end.endsOn)}</MetricValue>
        )}
        <MetricLine>{ending ? (end.cancelledOn ? "Paid until then" : "In effect until then") : "Nothing more expected"}</MetricLine>
      </MetricCard>
    );
  }

  if (hasStockRange(item)) return <StockCard item={item} />;

  const status = dueStatus(item);
  if (!item.predictedNext || !status) {
    return (
      <MetricCard icon={<CalendarClock />} label="Next" color={color}>
        <MetricEmpty>No date yet</MetricEmpty>
      </MetricCard>
    );
  }

  const overdue = status.tone === "overdue";
  const tint = overdue ? "var(--destructive)" : color;
  return (
    <MetricCard
      icon={<CalendarClock />}
      label={item.type === "subscription" ? "Next renewal" : "Next due"}
      color={tint}
      time={shortDate(item.predictedNext)}
      chart={<MetricBar percent={status.progress * 100} color={tint} start="Paid" end="Due" />}
    >
      {status.days === 0 ? (
        <MetricValue>Today</MetricValue>
      ) : (
        <MetricValue unit={overdue ? "days overdue" : status.days === 1 ? "day" : "days"}>{Math.abs(status.days)}</MetricValue>
      )}
      {item.predictionConfidence === "estimated" && <MetricLine>Estimated until there&apos;s more history</MetricLine>}
    </MetricCard>
  );
}

function StockCard({ item }: { item: Item }) {
  const color = TYPE_META[item.type].colorVar;
  const overrun = stockPhase(item) === "overrun";
  const daysLeft = stockDaysLeft(item);
  const tint = overrun ? "var(--destructive)" : color;
  const bar = <MetricBar percent={stockPercent(item)} color={tint} start="New" end="Used up" />;

  if (usesQuantityStock(item)) {
    const out = isOutOfStock(item);
    return (
      <MetricCard icon={<Package />} label="In stock" color={out ? "var(--destructive)" : color} chart={bar}>
        {out ? <MetricValue tone="alert">Out of stock</MetricValue> : <MetricValue unit="left">{item.stockCount}</MetricValue>}
        <MetricLine>
          {overrun
            ? `The current one is ${plural(-daysLeft, "day")} past its usual life`
            : `The current one lasts about ${plural(daysLeft, "more day")}`}
        </MetricLine>
      </MetricCard>
    );
  }

  return (
    <MetricCard icon={<Package />} label="Current one" color={tint} chart={bar}>
      <MetricValue unit={`${Math.abs(daysLeft) === 1 ? "day" : "days"} ${overrun ? "over" : "left"}`} tone={overrun ? "alert" : undefined}>
        {overrun ? -daysLeft : `~${daysLeft}`}
      </MetricValue>
      <MetricLine>{item.stockCount > 0 ? `${plural(item.stockCount, "spare")} on hand` : "No spares on hand"}</MetricLine>
    </MetricCard>
  );
}
