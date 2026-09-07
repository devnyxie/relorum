import { cn } from "@/lib/utils";
import { stockDaysLeft, stockPercent, stockPhase, type Item } from "@/lib/domain";

// Stock depletion gauge for consumable/durable items - full while "still
// have plenty" (days since last logged <= intervalMinDays), draining
// linearly toward intervalMaxDays, then "overrun" past that with nothing
// logged yet. Replaces the old "Avg interval"/"Predicted" stat cards for
// items with a real stored range - see hasStockRange in lib/domain.ts.
export function StockGauge({ item, footer }: { item: Item; footer?: React.ReactNode }) {
  const percent = stockPercent(item);
  const phase = stockPhase(item);
  const daysLeft = stockDaysLeft(item);

  const label =
    phase === "overrun"
      ? `Overdue by ${Math.abs(daysLeft)} day${Math.abs(daysLeft) === 1 ? "" : "s"}`
      : phase === "full"
        ? "Fully stocked"
        : `~${daysLeft} day${daysLeft === 1 ? "" : "s"} left`;

  return (
    <div className="flex w-full flex-col gap-1.5 rounded-md border border-border p-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] uppercase tracking-wide text-faint">Stock</span>
        <span className={cn("text-[11px] font-medium", phase === "overrun" ? "text-destructive" : "text-foreground")}>
          {label}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-card">
        <div
          className={cn("h-full rounded-full transition-all", phase === "overrun" ? "bg-destructive" : "bg-accent")}
          style={{ width: `${percent}%` }}
        />
      </div>
      {footer && <div className="flex justify-end">{footer}</div>}
    </div>
  );
}
