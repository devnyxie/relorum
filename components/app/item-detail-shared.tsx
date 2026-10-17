"use client";

import { DurationRangeInput } from "./duration-input";
import { AutosaveText, FieldSelect } from "./autosave-field";
import { useSerialSave } from "@/lib/save";
import { formatInterval, presetForDays } from "@/lib/interval";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { MoneyAddon } from "./money-addon";
import { Input } from "@/components/ui/input";
import { EditorActions } from "./editor-actions";
import { useEffect, useState } from "react";
import { CalendarClock, Gauge, History, Link2, Pencil, Plus, RefreshCw, Repeat } from "lucide-react";
import {
  type Item,
  type PlanningVisibility,
  TYPE_META,
  LOG_ACTION_LABELS,
  agoLabel,
  hasStockRange,
  isBankFed,
  isOutOfStock,
  isStockType,
  shortDate,
  stockPhase,
  subscriptionRenewalLocked,
  usesQuantityStock,
} from "@/lib/domain";
import { CUSTOM_INTERVAL_VALUE, MAX_STOCK_COUNT, cadenceOptionsFor } from "@/lib/items-api";
import { useAuth, useCurrency } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { PropertyRow } from "@/components/ui/property-row";
import { StockGauge } from "./stock-gauge";
import { QuantityGauge } from "./quantity-gauge";
import { numericInput } from "@/lib/numeric-input";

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

// updateItem() is a full-replace PATCH (lib/items-api.ts), not a
// per-field endpoint - every inline editor on the item page reconstructs
// the item's current full field set with just its own field overridden,
// through this one helper, rather than each editor guessing which fields
// the server expects for this item's type/linking state.
export type EditPayload = {
  name: string;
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
    page?: string;
    price?: number;
    intervalDays?: number;
    intervalMinDays?: number;
    intervalMaxDays?: number;
    planningVisibility?: PlanningVisibility;
  }>,
): EditPayload {
  const linked = isBankFed(item);
  const stockType = isStockType(item);
  const showCadence = !stockType && !linked;
  const showRange = stockType && !linked;
  return {
    name: overrides.name ?? item.name,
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
// gets the fixed-cadence "Repeats"/"Predicted" rows.
export function ItemStatCards({
  item,
  onEdit,
  onAdjustStockCount,
}: {
  item: Item;
  onEdit: (input: EditPayload) => Promise<void>;
  onAdjustStockCount: (count: number) => Promise<void>;
}) {
  const meta = TYPE_META[item.type];
  const hasHistory = item.history.length > 0;
  const [calibrating, setCalibrating] = useState(false);
  const canEditCadence = !isBankFed(item) && !isStockType(item);

  useEffect(() => {
    setCalibrating(false);
  }, [item.id]);

  if (usesQuantityStock(item) || hasStockRange(item)) {
    return (
      <>
        <PropertyRow label="Stock" icon={Gauge}>
          {calibrating ? (
            <ItemStockCalibration
              item={item}
              onEdit={onEdit}
              onAdjustStockCount={onAdjustStockCount}
              onDone={() => setCalibrating(false)}
            />
          ) : (
            <div className="group/row flex items-center gap-2">
              {usesQuantityStock(item) ? (
                <QuantityGauge item={item} color={meta.colorVar} />
              ) : (
                <StockGauge item={item} color={meta.colorVar} />
              )}
              <RowEditButton onClick={() => setCalibrating(true)} />
            </div>
          )}
        </PropertyRow>
        <PropertyRow label={usesQuantityStock(item) ? "Last used" : "Last logged"} icon={History}>
          {hasHistory ? agoLabel(item.lastLogged) : "No history yet"}
        </PropertyRow>
      </>
    );
  }

  return (
    <>
      <PropertyRow label="Repeats" icon={Repeat}>
        {canEditCadence ? (
          <ItemCadenceField item={item} onSave={(intervalDays) => onEdit(buildEditPayload(item, { intervalDays }))} />
        ) : (
          <span>{formatInterval(item.avgIntervalDays)}</span>
        )}
      </PropertyRow>
      <PropertyRow label="Last logged" icon={History}>{hasHistory ? agoLabel(item.lastLogged) : "No history yet"}</PropertyRow>
      <PropertyRow label="Predicted" icon={CalendarClock}>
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
    !isBankFed(item) &&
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
  const currency = useCurrency();

  // In-progress "add stock" UI shouldn't carry over to a different item
  // when this stays mounted across a client-side item switch.
  useEffect(() => {
    setAddingStock(false);
  }, [item.id]);

  if (isBankFed(item)) {
    return (
      <p className="flex items-center gap-1.5 text-footnote text-muted-foreground">
        <Link2 className="h-3.5 w-3.5" />
        Tracked automatically from your bank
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
    <div className="flex w-full flex-col gap-1.5 rounded-md bg-raised p-2">
      <div className="flex items-center gap-2">
        <Input
          autoFocus
          aria-label="Quantity"
          value={quantity}
          {...numericInput("integer", setQuantity)}
          placeholder="Qty"
        />
        <InputGroup>
          <MoneyAddon currency={currency} />
          <InputGroupInput
            aria-label="Price"
            value={price}
            {...numericInput("decimal", setPrice)}
            placeholder="Price (optional)"
          />
        </InputGroup>
      </div>
      <EditorActions saveLabel="Add" saveDisabled={!quantityValid || !priceValid} onSave={() => onSave(parsedQuantity!, parsedPrice ?? undefined)} onCancel={onCancel} />
    </div>
  );
}

// Cadence preset, or a custom day count - same options as the add-item
// flow (cadenceOptionsFor). A preset saves when picked; Custom reveals the
// day count, which saves on blur.
function ItemCadenceField({ item, onSave }: { item: Item; onSave: (intervalDays: number) => Promise<void> }) {
  const options = cadenceOptionsFor(item.type);
  const matched = presetForDays(item.avgIntervalDays);
  const preset = options.find((o) => o.value === matched?.value || o.days === item.avgIntervalDays);
  const [custom, setCustom] = useState(!preset);
  const { queue } = useSerialSave(onSave);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <FieldSelect
        ariaLabel="Cadence"
        value={custom || !preset ? CUSTOM_INTERVAL_VALUE : preset.value}
        options={[...options.map(({ value, label }) => ({ value, label })), { value: CUSTOM_INTERVAL_VALUE, label: "Custom" }]}
        onChange={(next) => {
          if (next === CUSTOM_INTERVAL_VALUE) return setCustom(true);
          setCustom(false);
          const days = options.find((o) => o.value === next)?.days;
          if (days && days !== item.avgIntervalDays) queue(days);
        }}
      />
      {custom && (
        <AutosaveText
          value={String(item.avgIntervalDays)}
          format={(days) => `Every ${days} days`}
          numeric="integer"
          parse={(raw) => {
            const days = parseInt(raw, 10);
            return Number.isNaN(days) || days <= 0 ? null : String(days);
          }}
          onSave={(days) => onSave(Number(days))}
          ariaLabel="Custom interval in days"
        />
      )}
    </div>
  );
}

// Calibrating stock: the min/max day range (saved together, once focus
// leaves it) and a raw stock-count correction, each saved on its own.
function ItemStockCalibration({
  item,
  onEdit,
  onAdjustStockCount,
  onDone,
}: {
  item: Item;
  onEdit: (input: EditPayload) => Promise<void>;
  onAdjustStockCount: (count: number) => Promise<void>;
  onDone: () => void;
}) {
  const savedMin = String(item.intervalMinDays ?? item.avgIntervalDays);
  const savedMax = String(item.intervalMaxDays ?? item.avgIntervalDays);
  const [range, setRange] = useState({ min: savedMin, max: savedMax });
  const { queue } = useSerialSave((next: { intervalMinDays: number; intervalMaxDays: number }) =>
    onEdit(buildEditPayload(item, next)),
  );

  function commitRange() {
    const min = parseInt(range.min, 10);
    const max = parseInt(range.max, 10);
    if (Number.isNaN(min) || Number.isNaN(max) || min <= 0 || max < min) {
      setRange({ min: savedMin, max: savedMax });
      return;
    }
    if (range.min !== savedMin || range.max !== savedMax) queue({ intervalMinDays: min, intervalMaxDays: max });
  }

  return (
    <div className="flex w-full flex-col gap-2 rounded-md bg-raised p-2">
      <div
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commitRange();
        }}
      >
        <DurationRangeInput
          min={range.min}
          max={range.max}
          onChange={setRange}
          minLabel="Shortest interval"
          maxLabel="Longest interval"
        />
      </div>
      <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-1.5">
        <span className="text-caption text-muted-foreground">Current stock</span>
        <AutosaveText
          value={String(item.stockCount)}
          numeric="integer"
          parse={(raw) => {
            const count = parseInt(raw, 10);
            return Number.isNaN(count) || count < 0 || count > MAX_STOCK_COUNT ? null : String(count);
          }}
          onSave={(count) => onAdjustStockCount(Number(count))}
          ariaLabel="Current stock"
          className="text-right tabular-nums"
        />
      </div>
      <Button variant="outline" size="field" className="self-end pointer-coarse:self-stretch" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}
