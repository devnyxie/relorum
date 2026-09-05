"use client";

import { useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { CATEGORIES, TODAY, toISO, type ItemType } from "@/lib/jinsei";
import {
  CUSTOM_INTERVAL_VALUE as CUSTOM_VALUE,
  ITEM_TYPE_OPTIONS,
  OBLIGATION_CADENCES,
  SUBSCRIPTION_CADENCES,
  type CreateItemDraft,
} from "@/lib/items-api";
import { useAuth } from "@/lib/auth-context";
import { ItemIcon } from "./item-icon";

// Recurrence is genuinely different per type - consumable/durable take a
// min/max day "stock range" estimate (a gauge learned/recalibrated over
// time, see server/items.go's recomputeStockStats), never a single fixed
// number; subscription/obligation ask for an explicit cadence preset. This
// mapping from UI option to days lives here, next to the options
// themselves, and is sent to the backend as plain day counts - see
// lib/items-api.ts.

// Minimal shape this modal needs from a suggested recurring payment (see
// lib/bank-api.ts's PaymentSeries) - just enough to seed a name, not a
// dependency on that whole type.
export interface TrackSeriesSeed {
  displayName: string;
}

export function AddItemModal({
  onClose,
  onSave,
  onTrack,
  trackSeries,
}: {
  onClose: () => void;
  // Exactly one of onSave/onTrack is ever called by a given instance,
  // selected once at render time by whether trackSeries is set - both
  // optional so each call site only has to supply the one it needs.
  onSave?: (draft: CreateItemDraft) => void;
  // When trackSeries is set, this modal is seeding a new item from an
  // already-detected recurring payment (see docs/ideas/pattern-recognizer.md,
  // "Track as item") instead of a plain manual add - the same form,
  // narrowed to just what that flow needs. Name/type/category are the only
  // real inputs: price/cadence/anchor-date are meaningless here, since a
  // bank-linked item's are always derived live from the linked payment
  // series, never manually set (see server/items.go's enrichItems) - so
  // those fields are hidden entirely rather than collected and discarded.
  onTrack?: (input: { itemName: string; itemType: ItemType; category: string }) => void;
  trackSeries?: TrackSeriesSeed | null;
}) {
  const isTracking = trackSeries != null;
  const [name, setName] = useState(trackSeries?.displayName ?? "");
  // Bank-detected payments are overwhelmingly recurring bills, not stock to
  // track - "obligation" is a better default here than plain Add's
  // "consumable", though either can still be changed before saving.
  const [type, setType] = useState<ItemType>(isTracking ? "obligation" : "consumable");
  const [category, setCategory] = useState(CATEGORIES[0].name);
  const [notes, setNotes] = useState("");
  const [anchorDate, setAnchorDate] = useState(toISO(TODAY));
  const [price, setPrice] = useState("");
  const [cadence, setCadence] = useState(SUBSCRIPTION_CADENCES[1].value); // monthly
  const [customDays, setCustomDays] = useState("");
  const [rangeMinDays, setRangeMinDays] = useState("25");
  const [rangeMaxDays, setRangeMaxDays] = useState("35");
  const { user } = useAuth();
  const currency = user?.currency || "USD";

  const isStockType = type === "consumable" || type === "durable";
  const cadenceOptions = type === "obligation" ? OBLIGATION_CADENCES : SUBSCRIPTION_CADENCES;

  function resolvedIntervalDays(): number | null {
    if (cadence === CUSTOM_VALUE) {
      const n = parseInt(customDays, 10);
      return n > 0 ? n : null;
    }
    return cadenceOptions.find((c) => c.value === cadence)?.days ?? null;
  }

  const parsedMinDays = rangeMinDays.trim() === "" ? null : parseInt(rangeMinDays, 10);
  const parsedMaxDays = rangeMaxDays.trim() === "" ? null : parseInt(rangeMaxDays, 10);
  const rangeValid =
    parsedMinDays !== null && parsedMinDays > 0 && parsedMaxDays !== null && parsedMaxDays >= parsedMinDays;

  const parsedPrice = price.trim() === "" ? null : Number(price);
  const priceValid = price.trim() === "" || (parsedPrice !== null && !Number.isNaN(parsedPrice) && parsedPrice >= 0);
  const intervalDays = resolvedIntervalDays();

  const canSave = isTracking
    ? name.trim().length > 0
    : name.trim().length > 0 &&
      anchorDate.length > 0 &&
      priceValid &&
      (isStockType
        ? rangeValid
        : intervalDays !== null && parsedPrice !== null && parsedPrice >= 0);

  function handleSave() {
    if (!canSave) return;
    if (isTracking) {
      onTrack?.({ itemName: name.trim(), itemType: type, category });
      return;
    }
    const base = { name: name.trim(), category, notes: notes.trim() || undefined, anchorDate };
    if (isStockType) {
      onSave?.({
        type: type as "consumable" | "durable",
        ...base,
        intervalMinDays: parsedMinDays!,
        intervalMaxDays: parsedMaxDays!,
        price: parsedPrice ?? undefined,
      });
    } else {
      onSave?.({ type: type as "subscription" | "obligation", ...base, intervalDays: intervalDays!, price: parsedPrice ?? 0 });
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-background/70 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isTracking ? "Track as item" : "Add item"}
        className="relative w-full max-w-md rounded-xl border border-border bg-popover p-5 duration-150 animate-in fade-in zoom-in-95"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[15px] font-medium text-foreground">
            {isTracking ? "Track as item" : "Add item"}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto">
          <Field label="Name">
            <div className="flex items-center gap-2.5">
              <ItemIcon item={{ name: name || "Item", category, type }} size="md" className="shrink-0" />
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Toothpaste, Netflix…"
                className="w-full rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
              />
            </div>
          </Field>

          {/* Type - a plain native <select>, same as Category right below.
              Every custom hoverable multi-button version of this control
              (a segmented pill row, then a card grid) kept reproducing a
              "wrong button highlights" report that never showed up in
              direct browser/DOM testing (screenshots, computed styles,
              :hover matches all came back clean) - rather than chase that
              mismatch further, this removes the custom hover/selected CSS
              entirely. A native select has no such state for anything to
              get wrong: the browser owns hover/focus/selection, not this
              component. See docs/ideas/items-rework-plan.md's Phase 3
              addendum. */}
          <Field label="Type">
            <div className="relative">
              <select
                value={type}
                onChange={(e) => setType(e.target.value as ItemType)}
                className="w-full appearance-none rounded-md border border-border bg-card px-3 py-2 pr-9 text-[13px] capitalize text-foreground transition-colors focus:border-accent focus:outline-none"
              >
                {ITEM_TYPE_OPTIONS.map(({ value: t }) => (
                  <option key={t} value={t} className="bg-popover">
                    {t}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
            </div>
          </Field>

          <Field label="Category">
            <div className="relative">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full appearance-none rounded-md border border-border bg-card px-3 py-2 pr-9 text-[13px] text-foreground transition-colors focus:border-accent focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.name} className="bg-popover">
                    {c.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
            </div>
          </Field>

          {/* Schedule & cost - genuinely different per type (a fixed
              cadence vs. a learned min/max range), grouped into its own
              panel so the form reads as two zones (identity, then
              schedule/cost) instead of one undifferentiated stack of
              fields. None of it applies when tracking a bank-detected
              payment: those are always derived live from the linked
              series, never collected here (see the onTrack branch above). */}
          {!isTracking && (
            <div className="flex flex-col gap-3 rounded-lg border border-border/60 bg-card/30 p-3">
              {(type === "subscription" || type === "obligation") && (
                <Field label="Cadence">
                  <div className="flex gap-2">
                    <div className="relative w-full">
                      <select
                        value={cadence}
                        onChange={(e) => setCadence(e.target.value)}
                        className="w-full appearance-none rounded-md border border-border bg-card px-3 py-2 pr-9 text-[13px] text-foreground transition-colors focus:border-accent focus:outline-none"
                      >
                        {cadenceOptions.map((c) => (
                          <option key={c.value} value={c.value} className="bg-popover">
                            {c.label}
                          </option>
                        ))}
                        <option value={CUSTOM_VALUE} className="bg-popover">
                          Custom
                        </option>
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
                    </div>
                    {cadence === CUSTOM_VALUE && (
                      <input
                        type="number"
                        min={1}
                        value={customDays}
                        onChange={(e) => setCustomDays(e.target.value)}
                        placeholder="Days"
                        className="w-24 shrink-0 rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
                      />
                    )}
                  </div>
                </Field>
              )}

              {isStockType && (
                <Field label={type === "consumable" ? "Refill range" : "Replace range"}>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      value={rangeMinDays}
                      onChange={(e) => setRangeMinDays(e.target.value)}
                      placeholder="Low"
                      className="w-full rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
                    />
                    <span className="shrink-0 text-[12px] text-faint">to</span>
                    <input
                      type="number"
                      min={1}
                      value={rangeMaxDays}
                      onChange={(e) => setRangeMaxDays(e.target.value)}
                      placeholder="High"
                      className="w-full rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
                    />
                    <span className="shrink-0 text-[12px] text-faint">days</span>
                  </div>
                </Field>
              )}

              <Field
                label={
                  type === "consumable"
                    ? "First logged"
                    : type === "subscription"
                      ? "Next renewal"
                      : type === "durable"
                        ? "Last replaced"
                        : "Due date"
                }
              >
                <input
                  type="date"
                  value={anchorDate}
                  onChange={(e) => setAnchorDate(e.target.value)}
                  className="w-full rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground focus:border-accent focus:outline-none"
                />
              </Field>

              <Field
                label={
                  type === "obligation"
                    ? "Amount"
                    : type === "consumable" || type === "durable"
                      ? "Price (optional)"
                      : "Price"
                }
              >
                <div className="flex items-center gap-2 rounded-md border border-border bg-card pl-3 focus-within:border-accent">
                  <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent">
                    {currency}
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="0.00"
                    className="w-full bg-transparent py-2 pr-3 text-[13px] text-foreground placeholder:text-faint focus:outline-none"
                  />
                </div>
              </Field>
            </div>
          )}

          {!isTracking && (
            <Field label="Notes (optional)">
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Anything worth remembering"
                className="w-full resize-none rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
              />
            </Field>
          )}

          <div className="mt-1 flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-md border border-border py-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-card"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canSave}
              onClick={handleSave}
              className="flex-2 rounded-md bg-accent py-2.5 text-[13px] font-medium text-accent-foreground shadow-sm transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100"
            >
              {isTracking ? "Track" : "Save"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[11px] font-medium uppercase tracking-wide text-faint">{label}</span>
      {children}
    </label>
  );
}
