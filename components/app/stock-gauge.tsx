import { formatIntervalRange } from "@/lib/interval";
import { cn } from "@/lib/utils";
import { stockDaysLeft, stockPercent, stockPhase, type Item } from "@/lib/domain";

// Stock depletion gauge for consumable/durable items - full while "still
// have plenty" (days since last logged <= intervalMinDays), draining
// linearly toward intervalMaxDays, then "overrun" past that with nothing
// logged yet. Replaces the old "Avg interval"/"Predicted" stat cards for
// items with a real stored range - see hasStockRange in lib/domain.ts.
export function StockGauge({
  item,
  color = "var(--accent)",
}: {
  item: Item;
  // The owning item's TYPE_META color - lets the fill read as "this
  // item's identity", not a generic app-wide accent (see detail-panel.tsx).
  color?: string;
}) {
  const percent = stockPercent(item);
  const phase = stockPhase(item);
  const daysLeft = stockDaysLeft(item);
  const overrun = phase === "overrun";

  const label =
    phase === "overrun"
      ? `Overdue by ${Math.abs(daysLeft)} day${Math.abs(daysLeft) === 1 ? "" : "s"}`
      : phase === "full"
        ? "Fully stocked"
        : `~${daysLeft} day${daysLeft === 1 ? "" : "s"} left`;

  const rangeCaption =
    item.intervalMinDays != null &&
    item.intervalMaxDays != null &&
    item.intervalMaxDays > item.intervalMinDays
      ? `Typically lasts ${formatIntervalRange(item.intervalMinDays, item.intervalMaxDays)}`
      : null;

  return (
    <div className="flex w-full flex-col gap-2 rounded-lg border border-border bg-card/40 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-caption2 font-medium uppercase tracking-wide text-faint">Stock</span>
        <span className={cn("text-caption font-semibold", overrun ? "text-destructive" : "text-foreground")}>
          {label}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-border/60">
        <div
          className="h-full rounded-full transition-[width] duration-500 ease-out"
          style={{ width: `${percent}%`, backgroundColor: overrun ? "var(--destructive)" : color }}
        />
      </div>
      {rangeCaption && <span className="text-caption2 text-muted-foreground">{rangeCaption}</span>}
      {item.stockCount > 0 && (
        <span className="text-caption2 text-muted-foreground">
          +{item.stockCount} spare{item.stockCount > 1 ? "s" : ""} on hand
        </span>
      )}
    </div>
  );
}
