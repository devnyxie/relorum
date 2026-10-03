import { cn } from "@/lib/utils";
import { isOutOfStock, type Item } from "@/lib/domain";

// Real discrete-quantity gauge for consumable items - replaces the old
// time-based StockGauge for this type (durable keeps StockGauge unchanged,
// see detail-panel.tsx). No percent-bar: there's no honest denominator for
// a raw count (a 24-pack and a single tube aren't comparable on one 0-100
// scale), so this just shows the number plus a unit label. stockCount is
// derived server-side from item_events - see server/items.go's
// currentStockCount/enrichItems. Correcting the count lives in
// ItemStockRangeEditor (item-detail-shared.tsx), not here - this
// component is display-only.
export function QuantityGauge({
  item,
  color = "var(--accent)",
}: {
  item: Item;
  // The owning item's TYPE_META color - see StockGauge's same param.
  color?: string;
}) {
  const outOfStock = isOutOfStock(item);

  return (
    <div className="flex w-full flex-col gap-1 rounded-lg border border-border bg-card/40 p-3.5">
      <span className="text-caption2 font-medium uppercase tracking-wide text-faint">Stock</span>
      <div className="flex items-baseline gap-2">
        <span
          className="text-display font-semibold leading-none tabular-nums"
          style={{ color: outOfStock ? "var(--destructive)" : color }}
        >
          {item.stockCount}
        </span>
        <span className={cn("text-caption font-medium", outOfStock ? "text-destructive" : "text-muted-foreground")}>
          {outOfStock ? "out of stock" : item.stockCount === 1 ? "unit in stock" : "units in stock"}
        </span>
      </div>
    </div>
  );
}
