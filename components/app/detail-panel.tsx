"use client";

import { useEffect, useState } from "react";
import { X, RefreshCw, Link2, Plus, Trash2, Pencil, Check, ArrowDown } from "lucide-react";
import {
  type Item,
  type ItemType,
  type HistoryEvent,
  CATEGORIES,
  TYPE_META,
  EVENT_LABELS,
  LOG_ACTION_LABELS,
  agoLabel,
  shortDate,
  formatPrice,
  hasStockRange,
  isOutOfStock,
  stockPhase,
  subscriptionRenewalLocked,
  usesQuantityStock,
} from "@/lib/domain";
import { CUSTOM_INTERVAL_VALUE, SUBSCRIPTION_CADENCES, OBLIGATION_CADENCES, MAX_STOCK_COUNT } from "@/lib/items-api";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { ItemIcon } from "./item-icon";
import { StockGauge } from "./stock-gauge";
import { QuantityGauge } from "./quantity-gauge";
import { BankLinksSection } from "./bank-links-section";

export function DetailPanel({
  item,
  onClose,
  onLog,
  onExtend,
  onAddStock,
  onAdjustStockCount,
  onEdit,
  onEditHistoryEvent,
  onRemoveHistoryEvent,
  onRemoveHistoryEvents,
  onDelete,
  onLinkSeries,
  onUnlinkSeries,
}: {
  item: Item;
  onClose: () => void;
  onLog: () => void;
  onExtend: () => void;
  onAddStock: (quantity?: number, price?: number) => void;
  onAdjustStockCount: (count: number) => void;
  onEdit: (input: {
    name: string;
    category: string;
    notes?: string;
    intervalDays?: number;
    intervalMinDays?: number;
    intervalMaxDays?: number;
    price?: number;
  }) => void;
  onEditHistoryEvent: (
    eventId: string,
    input: { occurredAt: string; price?: number; notes?: string },
  ) => void;
  onRemoveHistoryEvent: (eventId: string) => void;
  onRemoveHistoryEvents: (eventIds: string[]) => void;
  onDelete: () => void;
  onLinkSeries: (seriesId: string) => void;
  onUnlinkSeries: () => void;
}) {
  const meta = TYPE_META[item.type];
  const [editing, setEditing] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [addingStock, setAddingStock] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedEventIds, setSelectedEventIds] = useState<Set<string>>(new Set());
  const { user } = useAuth();
  const currency = user?.currency || "USD";
  const hasHistory = item.history.length > 0;
  // True for either linking mechanism (one series, or a category/merchant/
  // keyword binding) - both derive history/cadence/price live rather than
  // storing them, so neither has anything here for manual editing to do.
  const isLinked = item.bankLinked || !!item.binding;
  // A bank-linked item's history is matched live from real transactions,
  // not backed by an item_events row at all - nothing there to edit/delete.
  const historyEditable = !isLinked;

  // The panel stays mounted while the user clicks between items (see
  // app/(app)/layout.tsx - no more `key={item.id}` there, so it doesn't
  // replay its slide-in entrance on every switch); these UI-only modes
  // don't carry over to a newly-selected item.
  useEffect(() => {
    setEditing(false);
    setEditingEventId(null);
    setAddingStock(false);
    setSelectMode(false);
    setSelectedEventIds(new Set());
  }, [item.id]);

  function toggleSelectMode() {
    setSelectMode((v) => !v);
    setSelectedEventIds(new Set());
  }

  function toggleEventSelected(id: string) {
    setSelectedEventIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <aside className="flex h-full w-[300px] shrink-0 flex-col border-l border-border bg-surface duration-200 ease-out animate-in slide-in-from-right">
      {/* Keyed by item.id so only this inner content remounts (and gets its
          own quick fade) when the selected item changes - the <aside>
          itself stays mounted across a switch, so its slide-in-from-right
          above only plays on a genuine open, not on every click. */}
      <div key={item.id} className="flex min-h-0 flex-1 flex-col animate-content-fade">
      {/* Header - a soft wash of the item's own TYPE_META color grounds the
          panel in which of the four variations (consumable/durable/
          subscription/obligation) this is; that color coding is a binding
          convention app-wide (see PRODUCT.md), not decoration here. */}
      <div
        className="relative border-b border-border p-5"
        style={{
          backgroundImage: `radial-gradient(120% 100% at 12% 0%, color-mix(in oklab, ${meta.colorVar} 16%, transparent), transparent 65%)`,
        }}
      >
        <button
          type="button"
          aria-label="Close panel"
          onClick={onClose}
          className="absolute right-3 top-3 rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>

        <ItemIcon item={item} size="lg" />

        {editing ? (
          <EditForm
            item={item}
            onCancel={() => setEditing(false)}
            onAdjustStockCount={onAdjustStockCount}
            onSave={(input) => {
              onEdit(input);
              setEditing(false);
            }}
          />
        ) : (
          <>
            <h2 className="mt-3 text-[17px] font-semibold tracking-tight text-foreground">{item.name}</h2>
            <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[12px]">
              <span
                className="flex shrink-0 items-center gap-1.5 font-medium capitalize"
                style={{ color: meta.colorVar }}
              >
                <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: meta.colorVar }} />
                {meta.label}
              </span>
              <span className="shrink-0 text-faint">·</span>
              <span className="min-w-0 truncate text-muted-foreground">{item.category}</span>
            </div>
          </>
        )}
      </div>

      {/* Stat cards - consumable gets a real discrete-quantity gauge
          (QuantityGauge), durable with a real stored range gets the
          day-based StockGauge, everything else gets the fixed-cadence
          "Avg interval"/"Predicted" cards. */}
      {usesQuantityStock(item) ? (
        <div className="flex flex-col gap-2.5 p-4">
          <QuantityGauge item={item} color={meta.colorVar} />
          <Stat label="Last used" value={hasHistory ? agoLabel(item.lastLogged) : "No history yet"} />
        </div>
      ) : hasStockRange(item) ? (
        <div className="flex flex-col gap-2.5 p-4">
          <StockGauge item={item} color={meta.colorVar} />
          <Stat label="Last logged" value={hasHistory ? agoLabel(item.lastLogged) : "No history yet"} />
        </div>
      ) : (
        <div className="p-4">
          <StatRow>
            <Stat bare label="Avg interval" value={`${item.avgIntervalDays} days`} />
            <Stat bare label="Last logged" value={hasHistory ? agoLabel(item.lastLogged) : "No history yet"} />
            <Stat bare label="Predicted" value={shortDate(item.predictedNext)} />
          </StatRow>
        </div>
      )}

      {/* Durable-only: with real stock now known exactly for consumable,
          this ambiguity-resolution prompt is only needed where the gauge is
          still a day-based guess. */}
      {item.type === "durable" &&
        hasStockRange(item) &&
        stockPhase(item) === "overrun" &&
        !isLinked &&
        item.stockCount === 0 && (
          <div className="mx-4 mb-2 flex flex-col gap-2 rounded-md border border-border bg-card p-3">
            <p className="text-[12px] text-muted-foreground">Still have some left?</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onExtend}
                className="flex-1 rounded-md border border-border py-1.5 text-[12px] text-foreground transition-colors hover:bg-popover"
              >
                Not yet
              </button>
              <button
                type="button"
                onClick={onLog}
                className="flex-1 rounded-md bg-accent py-1.5 text-[12px] font-medium text-accent-foreground transition-opacity hover:opacity-90"
              >
                I&apos;m out
              </button>
            </div>
          </div>
        )}

      {item.notes && !editing && (
        <p className="px-4 pb-2 text-[12px] leading-relaxed text-muted-foreground">{item.notes}</p>
      )}

      <BankLinksSection item={item} onLinkSeries={onLinkSeries} onUnlinkSeries={onUnlinkSeries} />

      {/* History */}
      <div className="min-h-0 flex-1 overflow-auto px-4">
        <div className="flex items-center justify-between px-1 pb-2 pt-2">
          <div className="flex items-center gap-1.5">
            <h3 className="text-[11px] font-medium uppercase tracking-widest text-faint">History</h3>
            {item.history.length > 1 && (
              <span className="flex items-center gap-0.5 text-[10px] normal-case tracking-normal text-faint">
                <ArrowDown className="h-2.5 w-2.5" />
                Newest first
              </span>
            )}
          </div>
          {historyEditable && item.history.length > 1 && (
            <button
              type="button"
              onClick={toggleSelectMode}
              className="text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {selectMode ? "Cancel" : "Select"}
            </button>
          )}
        </div>
        <ul>
          {item.history.map((e, i) => (
            <li key={e.id} className="group flex items-start gap-3 py-3">
              {editingEventId === e.id ? (
                <HistoryEventEditForm
                  event={e}
                  currency={currency}
                  onCancel={() => setEditingEventId(null)}
                  onSave={(input) => {
                    onEditHistoryEvent(e.id, input);
                    setEditingEventId(null);
                  }}
                />
              ) : (
                <>
                  {/* Marker column self-stretches to the row's full height
                      so the connector line below it reaches the next
                      entry's marker regardless of how tall this row's
                      notes/price content is. */}
                  <div className="relative flex w-5 shrink-0 flex-col items-center self-stretch">
                    {selectMode ? (
                      <button
                        type="button"
                        disabled={!e.deletable}
                        onClick={() => toggleEventSelected(e.id)}
                        aria-label={
                          !e.deletable
                            ? "This entry can't be deleted"
                            : selectedEventIds.has(e.id)
                              ? "Deselect entry"
                              : "Select entry"
                        }
                        title={!e.deletable ? "This entry can't be deleted" : undefined}
                        className={cn(
                          "z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                          !e.deletable
                            ? "cursor-not-allowed border-border bg-card text-transparent opacity-40"
                            : selectedEventIds.has(e.id)
                              ? "border-accent bg-accent text-accent-foreground"
                              : "border-border bg-card text-transparent",
                        )}
                      >
                        <Check className="h-3 w-3" />
                      </button>
                    ) : (
                      <span
                        className="z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                        style={{ backgroundColor: `color-mix(in oklab, ${meta.colorVar} 16%, var(--card))` }}
                      >
                        <RefreshCw className="h-2.5 w-2.5" style={{ color: meta.colorVar }} />
                      </span>
                    )}
                    {i !== item.history.length - 1 && (
                      <span aria-hidden className="mt-1 w-px flex-1 bg-border" />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[13px] text-foreground">{EVENT_LABELS[e.kind]}</span>
                    <span className="text-[11px] text-faint">{shortDate(e.date)}</span>
                    {e.notes && (
                      <span className="truncate text-[11px] text-muted-foreground">{e.notes}</span>
                    )}
                  </div>
                  {e.price != null && (
                    <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">
                      {formatPrice(e.price, currency)}
                    </span>
                  )}
                  {historyEditable && !selectMode && (
                    <div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        aria-label="Edit history entry"
                        onClick={() => setEditingEventId(e.id)}
                        className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      {e.deletable && (
                        <button
                          type="button"
                          aria-label="Delete history entry"
                          onClick={() => {
                            if (window.confirm("Delete this history entry? This can't be undone."))
                              onRemoveHistoryEvent(e.id);
                          }}
                          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-destructive"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      </div>

      {selectMode && selectedEventIds.size > 0 && (
        <div className="border-t border-border p-4 pt-3">
          <button
            type="button"
            disabled={selectedEventIds.size >= item.history.length}
            onClick={() => {
              if (
                window.confirm(
                  `Delete ${selectedEventIds.size} history ${selectedEventIds.size === 1 ? "entry" : "entries"}? This can't be undone.`,
                )
              ) {
                onRemoveHistoryEvents(Array.from(selectedEventIds));
                setSelectMode(false);
                setSelectedEventIds(new Set());
              }
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-destructive/40 py-2 text-[12px] font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {selectedEventIds.size >= item.history.length
              ? "Can't delete every entry"
              : `Delete ${selectedEventIds.size} selected`}
          </button>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-col gap-2 border-t border-border p-4">
        {isLinked ? (
          <p className="flex items-center justify-center gap-1.5 py-2.5 text-[12px] text-muted-foreground">
            <Link2 className="h-3.5 w-3.5" />
            Tracked automatically from linked bank payments
          </p>
        ) : (
          <>
            <button
              type="button"
              onClick={onLog}
              disabled={subscriptionRenewalLocked(item) || isOutOfStock(item)}
              title={
                subscriptionRenewalLocked(item)
                  ? `Next renewal available ${shortDate(item.predictedNext)}`
                  : isOutOfStock(item)
                    ? "Out of stock - log a purchase first"
                    : undefined
              }
              className="flex w-full items-center justify-center gap-1.5 rounded-md bg-accent py-2.5 text-[13px] font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {subscriptionRenewalLocked(item)
                ? `Renewed - next ${shortDate(item.predictedNext)}`
                : isOutOfStock(item)
                  ? "Out of stock"
                  : LOG_ACTION_LABELS[item.type]}
            </button>
            {hasStockRange(item) &&
              (addingStock ? (
                <AddStockForm
                  item={item}
                  currency={currency}
                  onSave={(quantity, price) => {
                    onAddStock(quantity, price);
                    setAddingStock(false);
                  }}
                  onCancel={() => setAddingStock(false)}
                />
              ) : (
                <button
                  type="button"
                  disabled={item.stockCount >= MAX_STOCK_COUNT}
                  onClick={() => setAddingStock(true)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-border py-2 text-[12px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {item.stockCount >= MAX_STOCK_COUNT
                    ? "Stock limit reached"
                    : item.type === "consumable"
                      ? "Restock"
                      : "Add backup"}
                </button>
              ))}
          </>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-border py-2 text-[13px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
          >
            <Pencil className="h-3.5 w-3.5" />
            {editing ? "Cancel" : "Edit item"}
          </button>
          <button
            type="button"
            aria-label={`Delete "${item.name}"`}
            onClick={() => {
              if (window.confirm(`Delete "${item.name}"? This can't be undone.`)) onDelete();
            }}
            className="flex w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      </div>
    </aside>
  );
}

// Cadence options per type, same source add-item-modal.tsx uses at
// creation - consumable/durable are excluded, they use the min/max stock
// range fields below instead (server/items.go rejects intervalDays for
// both, see updateItem).
function cadenceOptionsFor(type: ItemType) {
  if (type === "obligation") return OBLIGATION_CADENCES;
  return SUBSCRIPTION_CADENCES;
}

function EditForm({
  item,
  onSave,
  onCancel,
  onAdjustStockCount,
}: {
  item: Item;
  onSave: (input: {
    name: string;
    category: string;
    notes?: string;
    intervalDays?: number;
    intervalMinDays?: number;
    intervalMaxDays?: number;
    price?: number;
  }) => void;
  onCancel: () => void;
  onAdjustStockCount: (count: number) => void;
}) {
  const [name, setName] = useState(item.name);
  const [category, setCategory] = useState(item.category);
  const [notes, setNotes] = useState(item.notes ?? "");
  const [price, setPrice] = useState(item.price != null ? String(item.price) : "");
  const [stockCount, setStockCount] = useState(String(item.stockCount));
  const { user } = useAuth();
  const currency = user?.currency || "USD";

  const isStockType = item.type === "consumable" || item.type === "durable";
  const parsedStockCount = stockCount.trim() === "" ? null : parseInt(stockCount, 10);
  const stockCountValid =
    !isStockType || (parsedStockCount !== null && parsedStockCount >= 0 && parsedStockCount <= MAX_STOCK_COUNT);
  const cadenceOptions = cadenceOptionsFor(item.type);
  const matchingPreset = cadenceOptions.find((o) => o.days === item.avgIntervalDays);
  const [cadence, setCadence] = useState(matchingPreset?.value ?? CUSTOM_INTERVAL_VALUE);
  const [customDays, setCustomDays] = useState(
    matchingPreset ? "" : String(item.avgIntervalDays),
  );
  const [rangeMinDays, setRangeMinDays] = useState(
    item.intervalMinDays != null ? String(item.intervalMinDays) : String(item.avgIntervalDays),
  );
  const [rangeMaxDays, setRangeMaxDays] = useState(
    item.intervalMaxDays != null ? String(item.intervalMaxDays) : String(item.avgIntervalDays),
  );

  // Either linking mechanism (one series, or a category/merchant/keyword
  // binding) derives cadence/range/price live (see server/items/enrich.go),
  // not from this form - the server now physically can't store a manually-
  // edited value for either (00004_tracked_items.sql /
  // 00012_item_bindings.sql), so there's nothing here for these fields to
  // do beyond confuse the user with edits that would be silently discarded.
  const isLinked = item.bankLinked || !!item.binding;
  const showCadence = !isStockType && !isLinked;
  const showRange = isStockType && !isLinked;
  const resolvedIntervalDays =
    cadence === CUSTOM_INTERVAL_VALUE
      ? parseInt(customDays, 10)
      : (cadenceOptions.find((o) => o.value === cadence)?.days ?? null);
  const cadenceValid = !showCadence || (resolvedIntervalDays !== null && resolvedIntervalDays > 0);

  const parsedMinDays = rangeMinDays.trim() === "" ? null : parseInt(rangeMinDays, 10);
  const parsedMaxDays = rangeMaxDays.trim() === "" ? null : parseInt(rangeMaxDays, 10);
  const rangeValid =
    !showRange ||
    (parsedMinDays !== null && parsedMinDays > 0 && parsedMaxDays !== null && parsedMaxDays >= parsedMinDays);

  // Required for subscription/obligation, optional for consumable/durable -
  // same rule as add-item-modal.tsx at creation.
  const priceRequired = !isLinked && (item.type === "subscription" || item.type === "obligation");
  const parsedPrice = price.trim() === "" ? null : Number(price);
  const priceValid =
    isLinked ||
    (!priceRequired && price.trim() === "") ||
    (parsedPrice !== null && !Number.isNaN(parsedPrice) && parsedPrice >= 0);

  return (
    <div className="mt-3 flex flex-col gap-2">
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-[13px] text-foreground focus:border-accent focus:outline-none"
      />
      <select
        value={category}
        onChange={(e) => setCategory(e.target.value)}
        className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-[13px] text-foreground focus:border-accent focus:outline-none"
      >
        {CATEGORIES.map((c) => (
          <option key={c.id} value={c.name} className="bg-popover">
            {c.name}
          </option>
        ))}
      </select>
      {showCadence && (
        <div className="flex gap-2">
          <select
            value={cadence}
            onChange={(e) => setCadence(e.target.value)}
            className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-[13px] text-foreground focus:border-accent focus:outline-none"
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
              className="w-20 shrink-0 rounded-md border border-border bg-card px-2.5 py-1.5 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
            />
          )}
        </div>
      )}
      {showRange && (
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            value={rangeMinDays}
            onChange={(e) => setRangeMinDays(e.target.value)}
            placeholder="Low"
            className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
          />
          <span className="shrink-0 text-[11px] text-faint">to</span>
          <input
            type="number"
            min={1}
            value={rangeMaxDays}
            onChange={(e) => setRangeMaxDays(e.target.value)}
            placeholder="High"
            className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
          />
          <span className="shrink-0 text-[11px] text-faint">days</span>
        </div>
      )}
      {isStockType && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-1.5">
          <span className="text-[13px] text-muted-foreground">Current stock</span>
          <input
            type="number"
            min={0}
            max={MAX_STOCK_COUNT}
            value={stockCount}
            onChange={(e) => setStockCount(e.target.value)}
            className="w-16 rounded-md border border-border bg-popover px-2 py-1 text-right text-[13px] text-foreground focus:border-accent focus:outline-none"
          />
        </div>
      )}
      {isLinked ? (
        <p className="flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-2 text-[12px] text-muted-foreground">
          <Link2 className="h-3.5 w-3.5 shrink-0" />
          Tracked automatically from linked bank payments
        </p>
      ) : (
        <div className="flex items-center gap-2 rounded-md border border-border bg-card pl-2.5 focus-within:border-accent">
          <span className="shrink-0 rounded-full bg-accent/15 px-1.5 py-0.5 text-[10px] font-medium text-accent">
            {currency}
          </span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder={priceRequired ? "0.00" : "Price (optional)"}
            className="w-full bg-transparent py-1.5 pr-2.5 text-[13px] text-foreground placeholder:text-faint focus:outline-none"
          />
        </div>
      )}
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        rows={2}
        placeholder="Notes (optional)"
        className="w-full resize-none rounded-md border border-border bg-card px-2.5 py-1.5 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
      />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={
            name.trim().length === 0 || !cadenceValid || !rangeValid || !priceValid || !stockCountValid
          }
          onClick={() => {
            if (isStockType && parsedStockCount !== null && parsedStockCount !== item.stockCount) {
              onAdjustStockCount(parsedStockCount);
            }
            onSave({
              name: name.trim(),
              category,
              notes: notes.trim() || undefined,
              intervalDays: showCadence ? resolvedIntervalDays! : undefined,
              intervalMinDays: showRange ? parsedMinDays! : undefined,
              intervalMaxDays: showRange ? parsedMaxDays! : undefined,
              price: isLinked ? undefined : (parsedPrice ?? undefined),
            });
          }}
          className="flex-1 rounded-md bg-accent py-1.5 text-[12px] font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-md border border-border py-1.5 text-[12px] text-muted-foreground hover:bg-card"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function HistoryEventEditForm({
  event,
  currency,
  onSave,
  onCancel,
}: {
  event: HistoryEvent;
  currency: string;
  onSave: (input: { occurredAt: string; price?: number; notes?: string }) => void;
  onCancel: () => void;
}) {
  const [date, setDate] = useState(event.date);
  const [price, setPrice] = useState(event.price != null ? String(event.price) : "");
  const [notes, setNotes] = useState(event.notes ?? "");

  const parsedPrice = price.trim() === "" ? null : Number(price);
  const priceValid =
    price.trim() === "" || (parsedPrice !== null && !Number.isNaN(parsedPrice) && parsedPrice >= 0);

  return (
    <div className="flex flex-1 flex-col gap-1.5 py-1">
      <div className="flex gap-1.5">
        <input
          autoFocus
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="w-full min-w-0 rounded-md border border-border bg-card px-2 py-1 text-[12px] text-foreground focus:border-accent focus:outline-none"
        />
        <div className="flex shrink-0 items-center gap-1 rounded-md border border-border bg-card pl-2">
          <span className="shrink-0 text-[10px] text-faint">{currency}</span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="0.00"
            className="w-16 bg-transparent py-1 pr-2 text-[12px] text-foreground placeholder:text-faint focus:outline-none"
          />
        </div>
      </div>
      <input
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Notes (optional)"
        className="w-full rounded-md border border-border bg-card px-2 py-1 text-[12px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
      />
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={date.length === 0 || !priceValid}
          onClick={() =>
            onSave({
              occurredAt: date,
              price: parsedPrice ?? undefined,
              notes: notes.trim() || undefined,
            })
          }
          className="flex-1 rounded-md bg-accent py-1 text-[11px] font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-md border border-border py-1 text-[11px] text-muted-foreground hover:bg-card"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// Logs a real stock purchase (quantity + optional price) - unlike the
// plain stock-count correction in EditForm above, this inserts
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
    <div className="flex flex-col gap-1.5 rounded-md border border-border p-2">
      <div className="flex items-center gap-2">
        <input
          autoFocus
          type="number"
          min={1}
          max={maxAddable}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          placeholder="Qty"
          className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-[12px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
        />
        <div className="flex w-full items-center gap-1 rounded-md border border-border bg-card pl-2">
          <span className="shrink-0 text-[10px] text-faint">{currency}</span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="Price (optional)"
            className="w-full bg-transparent py-1.5 pr-2 text-[12px] text-foreground placeholder:text-faint focus:outline-none"
          />
        </div>
      </div>
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={!quantityValid || !priceValid}
          onClick={() => onSave(parsedQuantity!, parsedPrice ?? undefined)}
          className="flex-1 rounded-md bg-accent py-1.5 text-[12px] font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Add
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-md border border-border py-1.5 text-[12px] text-muted-foreground hover:bg-card"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// Groups Stat siblings into one card with internal dividers instead of
// three separate bordered boxes - stacked rows (label left, value right)
// read cleaner than 3 squeezed columns at this panel's 300px width.
function StatRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col divide-y divide-border overflow-hidden rounded-lg border border-border">
      {children}
    </div>
  );
}

function Stat({ label, value, bare }: { label: string; value: string; bare?: boolean }) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-center justify-between gap-3",
        bare ? "px-3.5 py-2.5" : "flex-col items-start gap-1 rounded-lg border border-border bg-card/40 p-3",
      )}
    >
      <span className="truncate text-[10px] font-medium uppercase tracking-wide text-faint">{label}</span>
      <span className="truncate text-[13px] font-medium tabular-nums text-foreground/80">{value}</span>
    </div>
  );
}
