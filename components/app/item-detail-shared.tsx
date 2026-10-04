"use client";

import { useEffect, useState } from "react";
import { Link2, Pencil, Plus, RefreshCw } from "lucide-react";
import {
  type Item,
  type PlanningVisibility,
  TYPE_META,
  LOG_ACTION_LABELS,
  agoLabel,
  hasStockRange,
  isLinked,
  isOutOfStock,
  isStockType,
  shortDate,
  stockPhase,
  subscriptionRenewalLocked,
  usesQuantityStock,
} from "@/lib/domain";
import { CUSTOM_INTERVAL_VALUE, MAX_STOCK_COUNT, cadenceOptionsFor } from "@/lib/items-api";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { StockGauge } from "./stock-gauge";
import { QuantityGauge } from "./quantity-gauge";

// Pieces shared between the item detail sheet and the standalone item page
// (item-detail-body.tsx) - both render the exact same content, so this is
// the one place that owns the stat/quick-action rendering rather than two
// copies drifting apart.

// A predicted date derived from a fabricated placeholder cadence (see
// server/items/enrich.go's PredictionConfidence) rather than a real
// measurement - badges it instead of presenting it as fact. Small/muted by
// design: this is routine for a freshly-bound category/merchant/keyword
// item or a brand-new bank-linked series, not an error state.
export function EstimatedBadge({ item }: { item: Item }) {
  if (item.predictionConfidence !== "estimated") return null;
  return (
    <span
      title="Not enough history yet - this date is a rough guess, not a real schedule"
      className="ml-1.5 rounded-full bg-card px-1.5 py-0.5 text-caption2 font-medium text-faint"
    >
      est.
    </span>
  );
}

// The item page's "properties" idiom (label column + value column, no
// enclosing card) - siblings sit in a plain divide-y list at the call site.
export function PropertyRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-12 items-start gap-4 px-4 py-3 text-callout">
      <span className="w-28 shrink-0 pt-0.5 text-muted-foreground">{label}</span>
      <div className="min-w-0 flex-1 text-foreground">{children}</div>
    </div>
  );
}

// updateItem() is a full-replace PATCH (lib/items-api.ts), not a
// per-field endpoint - every inline editor on the item page reconstructs
// the item's current full field set with just its own field overridden,
// through this one helper, rather than each editor guessing which fields
// the server expects for this item's type/linking state.
export type EditPayload = {
  name: string;
  category: string;
  page?: string;
  intervalDays?: number;
  intervalMinDays?: number;
  intervalMaxDays?: number;
  price?: number;
  planningVisibility?: PlanningVisibility;
};

export function buildEditPayload(
  item: Item,
  overrides: Partial<{
    name: string;
    category: string;
    page?: string;
    price?: number;
    intervalDays?: number;
    intervalMinDays?: number;
    intervalMaxDays?: number;
    planningVisibility?: PlanningVisibility;
  }>,
): EditPayload {
  const linked = isLinked(item);
  const stockType = isStockType(item);
  const showCadence = !stockType && !linked;
  const showRange = stockType && !linked;
  return {
    name: overrides.name ?? item.name,
    category: overrides.category ?? item.category,
    page: "page" in overrides ? overrides.page : item.page,
    intervalDays: showCadence ? (overrides.intervalDays ?? item.avgIntervalDays) : undefined,
    intervalMinDays: showRange
      ? (overrides.intervalMinDays ?? item.intervalMinDays ?? item.avgIntervalDays)
      : undefined,
    intervalMaxDays: showRange
      ? (overrides.intervalMaxDays ?? item.intervalMaxDays ?? item.avgIntervalDays)
      : undefined,
    price: linked ? undefined : (overrides.price ?? item.price),
    planningVisibility: overrides.planningVisibility ?? item.planningVisibility,
  };
}

// Consumable gets a real discrete-quantity gauge (QuantityGauge), durable
// with a real stored range gets the day-based StockGauge, everything else
// gets the fixed-cadence "Avg interval"/"Predicted" rows. Renders as
// PropertyRow siblings and makes the Stock/Avg-interval row
// inline-editable via a hover-reveal pencil, matching
// item-history-timeline.tsx's convention.
export function ItemStatCards({
  item,
  onEdit,
  onAdjustStockCount,
}: {
  item: Item;
  onEdit: (input: EditPayload) => void;
  onAdjustStockCount: (count: number) => void;
}) {
  const meta = TYPE_META[item.type];
  const hasHistory = item.history.length > 0;
  const [editingStock, setEditingStock] = useState(false);
  const [editingCadence, setEditingCadence] = useState(false);
  const canEditCadence = !isLinked(item) && !isStockType(item);

  if (usesQuantityStock(item)) {
    return (
      <>
        <PropertyRow label="Stock">
          {editingStock ? (
            <ItemStockRangeEditor
              item={item}
              onSave={(input) => {
                onEdit(buildEditPayload(item, input));
                setEditingStock(false);
              }}
              onAdjustStockCount={onAdjustStockCount}
              onCancel={() => setEditingStock(false)}
            />
          ) : (
            <div className="group/row flex items-center gap-2">
              <QuantityGauge item={item} color={meta.colorVar} />
              <RowEditButton onClick={() => setEditingStock(true)} />
            </div>
          )}
        </PropertyRow>
        <PropertyRow label="Last used">{hasHistory ? agoLabel(item.lastLogged) : "No history yet"}</PropertyRow>
      </>
    );
  }

  if (hasStockRange(item)) {
    return (
      <>
        <PropertyRow label="Stock">
          {editingStock ? (
            <ItemStockRangeEditor
              item={item}
              onSave={(input) => {
                onEdit(buildEditPayload(item, input));
                setEditingStock(false);
              }}
              onAdjustStockCount={onAdjustStockCount}
              onCancel={() => setEditingStock(false)}
            />
          ) : (
            <div className="group/row flex items-center gap-2">
              <StockGauge item={item} color={meta.colorVar} />
              <RowEditButton onClick={() => setEditingStock(true)} />
            </div>
          )}
        </PropertyRow>
        <PropertyRow label="Last logged">{hasHistory ? agoLabel(item.lastLogged) : "No history yet"}</PropertyRow>
      </>
    );
  }

  return (
    <>
      <PropertyRow label="Avg interval">
        {editingCadence ? (
          <ItemCadenceEditor
            item={item}
            onSave={(intervalDays) => {
              onEdit(buildEditPayload(item, { intervalDays }));
              setEditingCadence(false);
            }}
            onCancel={() => setEditingCadence(false)}
          />
        ) : (
          <div className="group/row flex items-center gap-2">
            <span>{item.avgIntervalDays} days</span>
            {canEditCadence && <RowEditButton onClick={() => setEditingCadence(true)} />}
          </div>
        )}
      </PropertyRow>
      <PropertyRow label="Last logged">{hasHistory ? agoLabel(item.lastLogged) : "No history yet"}</PropertyRow>
      <PropertyRow label="Predicted">
        {shortDate(item.predictedNext)}
        <EstimatedBadge item={item} />
      </PropertyRow>
    </>
  );
}

// Hover-reveal pencil affordance for a property row that needs a boxed
// mini-form (Cadence, Stock range) instead of a single click-to-edit
// value - copies item-history-timeline.tsx's existing hover-reveal
// pencil styling rather than inventing a new one. Hidden-until-hover only
// kicks in at md (this app's desktop breakpoint, see lib/use-is-desktop.ts) -
// below that there's no pointer to hover with, so it defaults visible or a
// touch user could never discover it exists.
export function RowEditButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Edit"
      onClick={onClick}
      className="rounded-md p-1 text-muted-foreground transition-opacity hover:bg-card hover:text-foreground md:opacity-0 md:group-hover/row:opacity-100"
    >
      <Pencil className="h-3 w-3" />
    </button>
  );
}

// Durable-only: with real stock now known exactly for consumable, this
// ambiguity-resolution prompt is only needed where the gauge is still a
// day-based guess.
export function ItemStockOverrunPrompt({
  item,
  onExtend,
  onLog,
}: {
  item: Item;
  onExtend: () => void;
  onLog: () => void;
}) {
  const show =
    item.type === "durable" &&
    hasStockRange(item) &&
    stockPhase(item) === "overrun" &&
    !isLinked(item) &&
    item.stockCount === 0;
  if (!show) return null;

  return (
    <div className="mb-2 flex flex-col gap-2 rounded-md bg-raised p-3">
      <p className="text-footnote text-muted-foreground">Still have some left?</p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onExtend}
          className="flex-1 rounded-md border border-border py-1.5 text-footnote text-foreground transition-colors hover:bg-popover"
        >
          Not yet
        </button>
        <button
          type="button"
          onClick={onLog}
          className="flex-1 rounded-md bg-accent py-1.5 text-footnote font-medium text-accent-foreground transition-opacity hover:opacity-90"
        >
          I&apos;m out
        </button>
      </div>
    </div>
  );
}

// Log button + Restock/"Add backup" (with its inline AddStockForm) - the
// one-tap actions the item detail exposes identically whether it's shown
// as the sheet or the standalone page.
export function ItemQuickActions({
  item,
  onLog,
  onAddStock,
}: {
  item: Item;
  onLog: () => void;
  onAddStock: (quantity?: number, price?: number) => void;
}) {
  const [addingStock, setAddingStock] = useState(false);
  const { user } = useAuth();
  const currency = user?.currency || "USD";

  // In-progress "add stock" UI shouldn't carry over to a different item
  // when this stays mounted across a client-side item switch.
  useEffect(() => {
    setAddingStock(false);
  }, [item.id]);

  if (isLinked(item)) {
    return (
      <p className="flex items-center gap-1.5 text-footnote text-muted-foreground">
        <Link2 className="h-3.5 w-3.5" />
        Tracked automatically from linked bank payments
      </p>
    );
  }

  const logDisabled = subscriptionRenewalLocked(item) || isOutOfStock(item);
  const logTitle = subscriptionRenewalLocked(item)
    ? `Next renewal available ${shortDate(item.predictedNext)}`
    : isOutOfStock(item)
      ? "Out of stock - log a purchase first"
      : undefined;
  const logLabel = subscriptionRenewalLocked(item)
    ? `Renewed - next ${shortDate(item.predictedNext)}`
    : isOutOfStock(item)
      ? "Out of stock"
      : LOG_ACTION_LABELS[item.type];
  const restockLabel =
    item.stockCount >= MAX_STOCK_COUNT
      ? "Stock limit reached"
      : item.type === "consumable"
        ? "Restock"
        : "Add backup";

  const addStockForm = (
    <AddStockForm
      item={item}
      currency={currency}
      onSave={(quantity, price) => {
        onAddStock(quantity, price);
        setAddingStock(false);
      }}
      onCancel={() => setAddingStock(false)}
    />
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={onLog} disabled={logDisabled} title={logTitle}>
          <RefreshCw className="h-3.5 w-3.5" />
          {logLabel}
        </Button>
        {hasStockRange(item) && !addingStock && (
          <Button
            variant="outline"
            size="sm"
            disabled={item.stockCount >= MAX_STOCK_COUNT}
            onClick={() => setAddingStock(true)}
          >
            <Plus className="h-3.5 w-3.5" />
            {restockLabel}
          </Button>
        )}
      </div>
      {addingStock && addStockForm}
    </div>
  );
}

// Logs a real stock purchase (quantity + optional price) - unlike the
// plain stock-count correction in ItemStockRangeEditor below, this
// inserts item_events row(s) so it shows up in History and, if priced, in
// spend totals (see server/items.go's addStockPurchase). maxAddable
// clamps quantity so the resulting total can't exceed MAX_STOCK_COUNT.
function AddStockForm({
  item,
  currency,
  onSave,
  onCancel,
}: {
  item: Item;
  currency: string;
  onSave: (quantity: number, price?: number) => void;
  onCancel: () => void;
}) {
  const [quantity, setQuantity] = useState("1");
  const [price, setPrice] = useState("");

  const maxAddable = MAX_STOCK_COUNT - item.stockCount;
  const parsedQuantity = quantity.trim() === "" ? null : parseInt(quantity, 10);
  const quantityValid = parsedQuantity !== null && parsedQuantity > 0 && parsedQuantity <= maxAddable;

  const parsedPrice = price.trim() === "" ? null : Number(price);
  const priceValid =
    price.trim() === "" || (parsedPrice !== null && !Number.isNaN(parsedPrice) && parsedPrice >= 0);

  return (
    <div className="flex flex-col gap-1.5 rounded-md bg-raised p-2">
      <div className="flex items-center gap-2">
        <input
          autoFocus
          type="number"
          min={1}
          max={maxAddable}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          placeholder="Qty"
          className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-caption text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
        />
        <div className="flex w-full items-center gap-1 rounded-md border border-border bg-card pl-2">
          <span className="shrink-0 text-caption2 text-faint">{currency}</span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="Price (optional)"
            className="w-full bg-transparent py-1.5 pr-2 text-caption text-foreground placeholder:text-faint focus:outline-none"
          />
        </div>
      </div>
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={!quantityValid || !priceValid}
          onClick={() => onSave(parsedQuantity!, parsedPrice ?? undefined)}
          className="flex-1 rounded-md bg-accent py-1.5 text-caption font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Add
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-md border border-border py-1.5 text-caption text-muted-foreground hover:bg-card"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// Cadence preset + conditional custom-day count for subscription/
// obligation items (fixed schedule, not a stored range) - same options/
// validation lib/items-api.ts's cadenceOptionsFor already defines for the
// add-item flow, so a subscription always offers the same presets whether
// you're creating or editing one.
function ItemCadenceEditor({
  item,
  onSave,
  onCancel,
}: {
  item: Item;
  onSave: (intervalDays: number) => void;
  onCancel: () => void;
}) {
  const cadenceOptions = cadenceOptionsFor(item.type);
  const matchingPreset = cadenceOptions.find((o) => o.days === item.avgIntervalDays);
  const [cadence, setCadence] = useState(matchingPreset?.value ?? CUSTOM_INTERVAL_VALUE);
  const [customDays, setCustomDays] = useState(matchingPreset ? "" : String(item.avgIntervalDays));

  const resolvedIntervalDays =
    cadence === CUSTOM_INTERVAL_VALUE
      ? parseInt(customDays, 10)
      : (cadenceOptions.find((o) => o.value === cadence)?.days ?? null);
  const valid = resolvedIntervalDays !== null && resolvedIntervalDays > 0;

  return (
    <div className="flex flex-col gap-1.5 rounded-md bg-raised p-2">
      <div className="flex gap-2">
        <select
          autoFocus
          value={cadence}
          onChange={(e) => setCadence(e.target.value)}
          data-base-ui-swipe-ignore
          className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-caption text-foreground focus:border-accent focus:outline-none"
        >
          {cadenceOptions.map((o) => (
            <option key={o.value} value={o.value} className="bg-popover">
              {o.label}
            </option>
          ))}
          <option value={CUSTOM_INTERVAL_VALUE} className="bg-popover">
            Custom
          </option>
        </select>
        {cadence === CUSTOM_INTERVAL_VALUE && (
          <input
            type="number"
            min={1}
            value={customDays}
            onChange={(e) => setCustomDays(e.target.value)}
            placeholder="Days"
            className="w-20 shrink-0 rounded-md border border-border bg-card px-2 py-1.5 text-caption text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
          />
        )}
      </div>
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={!valid}
          onClick={() => onSave(resolvedIntervalDays!)}
          className="flex-1 rounded-md bg-accent py-1.5 text-caption font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-md border border-border py-1.5 text-caption text-muted-foreground hover:bg-card"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// Consumable/durable's stored min/max day range, bundled with a raw
// stock-count correction - kept together in one mini-form because
// item-edit-form.tsx (now removed) already bundled them the same way:
// both are infrequent calibration corrections on the same "Stock"
// concept, and splitting them across two separate row affordances would
// recreate the exact "where do I click" confusion this redesign removes.
function ItemStockRangeEditor({
  item,
  onSave,
  onAdjustStockCount,
  onCancel,
}: {
  item: Item;
  onSave: (input: { intervalMinDays: number; intervalMaxDays: number }) => void;
  onAdjustStockCount: (count: number) => void;
  onCancel: () => void;
}) {
  const [rangeMinDays, setRangeMinDays] = useState(
    item.intervalMinDays != null ? String(item.intervalMinDays) : String(item.avgIntervalDays),
  );
  const [rangeMaxDays, setRangeMaxDays] = useState(
    item.intervalMaxDays != null ? String(item.intervalMaxDays) : String(item.avgIntervalDays),
  );
  const [stockCount, setStockCount] = useState(String(item.stockCount));

  const parsedMinDays = rangeMinDays.trim() === "" ? null : parseInt(rangeMinDays, 10);
  const parsedMaxDays = rangeMaxDays.trim() === "" ? null : parseInt(rangeMaxDays, 10);
  const rangeValid =
    parsedMinDays !== null && parsedMinDays > 0 && parsedMaxDays !== null && parsedMaxDays >= parsedMinDays;

  const parsedStockCount = stockCount.trim() === "" ? null : parseInt(stockCount, 10);
  const stockCountValid =
    parsedStockCount !== null && parsedStockCount >= 0 && parsedStockCount <= MAX_STOCK_COUNT;

  function handleSave() {
    if (parsedStockCount !== null && parsedStockCount !== item.stockCount) {
      onAdjustStockCount(parsedStockCount);
    }
    onSave({ intervalMinDays: parsedMinDays!, intervalMaxDays: parsedMaxDays! });
  }

  return (
    <div className="flex flex-col gap-1.5 rounded-md bg-raised p-2">
      <div className="flex items-center gap-2">
        <input
          autoFocus
          type="number"
          min={1}
          value={rangeMinDays}
          onChange={(e) => setRangeMinDays(e.target.value)}
          placeholder="Low"
          className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-caption text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
        />
        <span className="shrink-0 text-caption2 text-faint">to</span>
        <input
          type="number"
          min={1}
          value={rangeMaxDays}
          onChange={(e) => setRangeMaxDays(e.target.value)}
          placeholder="High"
          className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-caption text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
        />
        <span className="shrink-0 text-caption2 text-faint">days</span>
      </div>
      <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-1.5">
        <span className="text-caption text-muted-foreground">Current stock</span>
        <input
          type="number"
          min={0}
          max={MAX_STOCK_COUNT}
          value={stockCount}
          onChange={(e) => setStockCount(e.target.value)}
          className="w-16 rounded-md border border-border bg-popover px-2 py-1 text-right text-caption text-foreground focus:border-accent focus:outline-none"
        />
      </div>
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={!rangeValid || !stockCountValid}
          onClick={handleSave}
          className="flex-1 rounded-md bg-accent py-1.5 text-caption font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-md border border-border py-1.5 text-caption text-muted-foreground hover:bg-card"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
