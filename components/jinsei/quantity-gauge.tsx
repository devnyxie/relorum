import { cn } from "@/lib/utils";
import { isOutOfStock, type Item } from "@/lib/jinsei";

// Real discrete-quantity gauge for consumable items - replaces the old
// time-based StockGauge for this type (durable keeps StockGauge unchanged,
// see detail-panel.tsx). No percent-bar: there's no honest denominator for
// a raw count (a 24-pack and a single tube aren't comparable on one 0-100
// scale), so this just shows the number plus a status badge. stockCount is
// derived server-side from item_events - see server/items.go's
// currentStockCount/enrichItems.
export function QuantityGauge({ item, footer }: { item: Item; footer?: React.ReactNode }) {
  const outOfStock = isOutOfStock(item);

  return (
    <div className="flex w-full flex-col gap-1.5 rounded-md border border-border p-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] uppercase tracking-wide text-faint">Stock</span>
        <span className={cn("text-[11px] font-medium", outOfStock ? "text-destructive" : "text-foreground")}>
          {outOfStock ? "Out of stock" : `${item.stockCount} in stock`}
        </span>
      </div>
      <div className={cn("text-2xl font-semibold tabular-nums", outOfStock ? "text-destructive" : "text-foreground")}>
        {item.stockCount}
      </div>
      {footer && <div className="flex justify-end">{footer}</div>}
    </div>
  );
}
