"use client";

import { ApproxPrimary } from "./approx-primary";
import { DurationRangeInput } from "./duration-input";
import { AutosaveText, FieldSelect } from "./autosave-field";
import { useSerialSave } from "@/lib/save";
import { formatInterval, formatIntervalRange, presetForDays } from "@/lib/interval";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { MoneyAddon } from "./money-addon";
import { Input } from "@/components/ui/input";
import { EditorActions } from "./editor-actions";
import { useEffect, useState } from "react";
import { Ban, Link2, Plus, RefreshCw } from "lucide-react";
import {
  type Item,
  type PlanningVisibility,
  TYPE_META,
  LOG_ACTION_LABELS,
  dueStatus,
  formatPrice,
  hasStockRange,
  isBankFed,
  isOutOfStock,
  isStockType,
  monthlyEquivalent,
  openCancellation,
  relativeLabel,
  shortDate,
  stockDaysLeft,
  stockPercent,
  stockPhase,
  subscriptionRenewalLocked,
  usesQuantityStock,
} from "@/lib/domain";
import { CUSTOM_INTERVAL_VALUE, MAX_STOCK_COUNT, cadenceOptionsFor } from "@/lib/items-api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { numericInput } from "@/lib/numeric-input";
import { SettingsRow, SettingsSection } from "./settings/settings-list";
import { DetailActions, DetailHero, ProgressTrack } from "./detail-layout";
import { CancelledStatusLine } from "./subscription-lifecycle";

// Pieces shared between the item detail sheet and the standalone item page
// (item-detail-body.tsx) - both render the exact same content, so this is
// the one place that owns the hero/action/schedule rendering rather than two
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

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// When the hero shows the item's own entered price, it doubles as the price
// editor, so the Schedule section doesn't repeat it.
function heroEditsPrice(item: Item) {
  return (
    item.price != null &&
    item.monthlySpend == null &&
    !isBankFed(item) &&
    !openCancellation(item) &&
    !hasStockRange(item)
  );
}

function ItemPriceField({
  item,
  onEdit,
  appearance,
}: {
  item: Item;
  onEdit: (input: EditPayload) => Promise<void>;
  appearance?: "field" | "plain";
}) {
  const priceRequired = item.type === "subscription" || item.type === "obligation";
  return (
    <AutosaveText
      value={item.price != null ? String(item.price) : ""}
      format={(price) => formatPrice(Number(price), item.currency)}
      numeric="decimal"
      emptyLabel="Add a price"
      parse={(raw) => {
        const trimmed = raw.trim();
        if (trimmed === "") return priceRequired ? null : "";
        const parsed = Number(trimmed);
        return Number.isNaN(parsed) || parsed < 0 ? null : trimmed;
      }}
      onSave={(price) => onEdit(buildEditPayload(item, { price: price === "" ? undefined : Number(price) }))}
      ariaLabel="Price"
      appearance={appearance}
      className="tabular-nums"
    />
  );
}

// The one number the item is about: what it costs per cycle (or how much
// stock is left), with how far the cycle has run as a bar and the due date as
// a sentence underneath.
export function ItemHero({ item, onEdit }: { item: Item; onEdit: (input: EditPayload) => Promise<void> }) {
  const currency = item.currency;
  const color = TYPE_META[item.type].colorVar;
  const cadence = formatInterval(item.avgIntervalDays).toLowerCase();

  if (openCancellation(item)) {
    return (
      <DetailHero
        value={
          item.price != null ? (
            <span className="text-muted-foreground line-through decoration-faint/60">{formatPrice(item.price, currency)}</span>
          ) : (
            <span className="text-muted-foreground">{item.lifecycle === "ending" ? "Ending" : "Ended"}</span>
          )
        }
        unit={item.price != null ? cadence : undefined}
        caption={<CancelledStatusLine item={item} />}
      />
    );
  }

  if (hasStockRange(item)) {
    const daysLeft = stockDaysLeft(item);
    const overrun = stockPhase(item) === "overrun";
    const bar = <ProgressTrack percent={stockPercent(item)} color={overrun ? "var(--destructive)" : color} />;
    const lasts =
      item.intervalMaxDays! > item.intervalMinDays!
        ? `Each one typically lasts ${formatIntervalRange(item.intervalMinDays!, item.intervalMaxDays!)}.`
        : null;

    if (usesQuantityStock(item)) {
      const out = isOutOfStock(item);
      return (
        <DetailHero
          value={<span className={cn(out && "text-destructive")}>{out ? "Out of stock" : `${item.stockCount} left`}</span>}
          visual={bar}
          caption={
            overrun
              ? `The current one is ${plural(-daysLeft, "day")} past its usual life.`
              : `The current one lasts about ${plural(daysLeft, "more day")}.`
          }
        />
      );
    }

    return (
      <DetailHero
        value={<span className={cn(overrun && "text-destructive")}>{overrun ? `${plural(-daysLeft, "day")} over` : `~${plural(daysLeft, "day")}`}</span>}
        unit={overrun ? "its usual life" : "left"}
        visual={bar}
        caption={
          <>
            {lasts}
            {item.stockCount > 0 && ` ${plural(item.stockCount, "spare")} on hand.`}
          </>
        }
      />
    );
  }

  const status = dueStatus(item);
  const bar = status && (
    <ProgressTrack percent={status.progress * 100} color={status.tone === "overdue" ? "var(--destructive)" : color} />
  );

  if (item.monthlySpend != null || item.price != null) {
    const perMonth = item.monthlySpend != null;
    // Only cadences of a month or shorter add up to a meaningful year.
    const yearly = !perMonth && item.avgIntervalDays <= 31 ? monthlyEquivalent(item) * 12 : null;
    const amount = perMonth ? item.monthlySpend! : item.price!;
    return (
      <DetailHero
        value={
          heroEditsPrice(item) ? (
            <ItemPriceField
              item={item}
              onEdit={onEdit}
              appearance="plain"
            />
          ) : (
            formatPrice(amount, currency)
          )
        }
        unit={
          <>
            {perMonth ? "a month on average" : cadence}
            <ApproxPrimary amount={amount} currency={currency} rate={item.primaryRate} className="ml-2" />
          </>
        }
        visual={bar}
        caption={
          <>
            <DueSentence item={item} />
            {yearly != null && ` ${formatPrice(yearly, currency)} a year.`}
            <EstimatedBadge item={item} />
          </>
        }
      />
    );
  }

  if (!item.predictedNext) return null;
  const when = relativeLabel(item.predictedNext);
  return (
    <DetailHero
      value={when.charAt(0).toUpperCase() + when.slice(1)}
      unit={`${status?.tone === "overdue" ? "was due" : "due"} ${shortDate(item.predictedNext)}`}
      visual={bar}
      caption={
        <>
          Repeats {cadence}.
          <EstimatedBadge item={item} />
        </>
      }
    />
  );
}

function DueSentence({ item }: { item: Item }) {
  const status = dueStatus(item);
  if (!status || item.predictedNext === null) return null;
  const { days, tone } = status;
  const when = shortDate(item.predictedNext);
  const verb = item.type === "subscription" ? "Renews" : "Due";

  if (tone === "overdue") {
    return (
      <>
        <span className="font-medium text-destructive">Overdue by {plural(-days, "day")}.</span> It was due {when}.
      </>
    );
  }
  if (days === 0) {
    return (
      <>
        {verb} <span className="font-medium text-accent">today</span>.
      </>
    );
  }
  return (
    <>
      {verb}{" "}
      <span className={cn("font-medium", tone === "soon" ? "text-accent" : "text-foreground")}>
        {relativeLabel(item.predictedNext)}
      </span>
      , on {when}.
    </>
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
    <div className="flex flex-col gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
      <p className="text-callout text-foreground">Still have some left?</p>
      <DetailActions>
        <Button variant="outline" size="field" onClick={onExtend}>
          Not yet
        </Button>
        <Button size="field" onClick={onLog}>
          I&apos;m out
        </Button>
      </DetailActions>
    </div>
  );
}

// The item's main actions: Log, plus Mark cancelled for a subscription or
// Restock/"Add backup" (with its inline AddStockForm) for stock. A cancelled
// subscription has none - it comes back through the lifecycle notice.
export function ItemQuickActions({
  item,
  onLog,
  onAddStock,
  onMarkCancelled,
}: {
  item: Item;
  onLog: () => void;
  onAddStock: (quantity?: number, price?: number) => void;
  onMarkCancelled: () => void;
}) {
  const [addingStock, setAddingStock] = useState(false);
  const currency = item.currency;

  // In-progress "add stock" UI shouldn't carry over to a different item
  // when this stays mounted across a client-side item switch.
  useEffect(() => {
    setAddingStock(false);
  }, [item.id]);

  if (item.lifecycle !== "active") return null;

  const cancelButton = item.type === "subscription" && (
    <Button variant="outline" size="action" onClick={onMarkCancelled}>
      <Ban />
      Mark cancelled
    </Button>
  );

  if (isBankFed(item)) {
    return (
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-1.5 text-footnote text-muted-foreground">
          <Link2 className="size-3.5" />
          Logged automatically from your bank
        </p>
        {cancelButton && <DetailActions>{cancelButton}</DetailActions>}
      </div>
    );
  }

  const lockedUntil = subscriptionRenewalLocked(item) ? item.predictedNext : null;
  const logDisabled = lockedUntil !== null || isOutOfStock(item);
  const logTitle = lockedUntil
    ? `Next renewal available ${shortDate(lockedUntil)}`
    : isOutOfStock(item)
      ? "Out of stock - log a purchase first"
      : undefined;
  const logLabel = lockedUntil
    ? `Renewed - next ${shortDate(lockedUntil)}`
    : isOutOfStock(item)
      ? "Out of stock"
      : LOG_ACTION_LABELS[item.type];
  const restockLabel =
    item.stockCount >= MAX_STOCK_COUNT
      ? "Stock limit reached"
      : item.type === "consumable"
        ? "Restock"
        : "Add backup";

  return (
    <div className="flex flex-col gap-2">
      <DetailActions>
        <Button size="action" onClick={onLog} disabled={logDisabled} title={logTitle}>
          <RefreshCw />
          <span className="truncate">{logLabel}</span>
        </Button>
        {cancelButton ||
          (hasStockRange(item) && (
            <Button
              variant="outline"
              size="action"
              disabled={item.stockCount >= MAX_STOCK_COUNT || addingStock}
              onClick={() => setAddingStock(true)}
            >
              <Plus />
              <span className="truncate">{restockLabel}</span>
            </Button>
          ))}
      </DetailActions>
      {addingStock && (
        <AddStockForm
          item={item}
          currency={currency}
          onSave={(quantity, price) => {
            onAddStock(quantity, price);
            setAddingStock(false);
          }}
          onCancel={() => setAddingStock(false)}
        />
      )}
    </div>
  );
}

// What sets the item's rhythm and cost: cadence (or, for stock, how long each
// one lasts and how many are on hand) and its price.
export function ItemScheduleSection({
  item,
  onEdit,
  onAdjustStockCount,
}: {
  item: Item;
  onEdit: (input: EditPayload) => Promise<void>;
  onAdjustStockCount: (count: number) => Promise<void>;
}) {
  const linked = isBankFed(item);

  return (
    <SettingsSection title="Schedule">
      {hasStockRange(item) ? (
        <>
          <SettingsRow label="Each one lasts">
            <ItemStockRangeField item={item} onEdit={onEdit} />
          </SettingsRow>
          <SettingsRow label={usesQuantityStock(item) ? "In stock" : "Spares"}>
            <AutosaveText
              value={String(item.stockCount)}
              numeric="integer"
              parse={(raw) => {
                const count = parseInt(raw, 10);
                return Number.isNaN(count) || count < 0 || count > MAX_STOCK_COUNT ? null : String(count);
              }}
              onSave={(count) => onAdjustStockCount(Number(count))}
              ariaLabel={usesQuantityStock(item) ? "In stock" : "Spares"}
              className="tabular-nums"
            />
          </SettingsRow>
        </>
      ) : (
        <SettingsRow label="Repeats">
          {!linked && !isStockType(item) ? (
            <ItemCadenceField item={item} onSave={(intervalDays) => onEdit(buildEditPayload(item, { intervalDays }))} />
          ) : (
            <span className="text-footnote text-muted-foreground">
              {formatInterval(item.avgIntervalDays)}
              {linked && ", from your bank"}
            </span>
          )}
        </SettingsRow>
      )}
      {!linked && !heroEditsPrice(item) && (
        <SettingsRow label="Price">
          <ItemPriceField item={item} onEdit={onEdit} />
        </SettingsRow>
      )}
    </SettingsSection>
  );
}

// Logs a real stock purchase (quantity + optional price) - unlike the
// plain stock-count correction in ItemScheduleSection, this inserts
// item_events row(s) so it shows up in History and, if priced, in spend
// totals (see server/items.go's addStockPurchase). maxAddable clamps
// quantity so the resulting total can't exceed MAX_STOCK_COUNT.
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
    <div className="flex w-full flex-col gap-1.5 rounded-xl bg-card p-2 ring-1 ring-foreground/10">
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

// The min/max day range, saved together once focus leaves it.
function ItemStockRangeField({ item, onEdit }: { item: Item; onEdit: (input: EditPayload) => Promise<void> }) {
  const savedMin = String(item.intervalMinDays ?? item.avgIntervalDays);
  const savedMax = String(item.intervalMaxDays ?? item.avgIntervalDays);
  const [range, setRange] = useState({ min: savedMin, max: savedMax });
  const { queue } = useSerialSave((next: { intervalMinDays: number; intervalMaxDays: number }) =>
    onEdit(buildEditPayload(item, next)),
  );

  useEffect(() => {
    setRange({ min: savedMin, max: savedMax });
  }, [savedMin, savedMax]);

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
    <div
      className="w-64 max-w-full"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commitRange();
      }}
    >
      <DurationRangeInput
        min={range.min}
        max={range.max}
        onChange={setRange}
        minLabel="Shortest it lasts"
        maxLabel="Longest it lasts"
      />
    </div>
  );
}
