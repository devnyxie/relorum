"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { CATEGORIES, TODAY, TYPE_META, toISO, type ItemType } from "@/lib/jinsei";
import {
  DURABLE_INTERVAL_PRESETS,
  ITEM_TYPE_OPTIONS,
  OBLIGATION_CADENCES,
  SUBSCRIPTION_CADENCES,
  type CreateItemDraft,
} from "@/lib/items-api";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { ItemIcon } from "./item-icon";

// Recurrence is genuinely different per type - a consumable has no
// recurrence input at all (it's learned from logged history over time,
// see server/items.go's recomputeConsumableStats), the other three ask for
// an explicit cadence/preset. This mapping from UI option to days lives
// here, next to the options themselves, and is sent to the backend as a
// plain intervalDays number - see lib/items-api.ts.
const CUSTOM_VALUE = "custom";

export function AddItemModal({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (draft: CreateItemDraft) => void;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState<ItemType>("consumable");
  const [category, setCategory] = useState(CATEGORIES[0].name);
  const [notes, setNotes] = useState("");
  const [anchorDate, setAnchorDate] = useState(toISO(TODAY));
  const [price, setPrice] = useState("");
  const [cadence, setCadence] = useState(SUBSCRIPTION_CADENCES[1].value); // monthly
  const [durablePreset, setDurablePreset] = useState(DURABLE_INTERVAL_PRESETS[1].value); // 3 months
  const [customDays, setCustomDays] = useState("");
  const { user } = useAuth();
  const currency = user?.currency || "USD";

  const cadenceOptions = type === "obligation" ? OBLIGATION_CADENCES : SUBSCRIPTION_CADENCES;

  function resolvedIntervalDays(): number | null {
    if (type === "subscription" || type === "obligation") {
      if (cadence === CUSTOM_VALUE) {
        const n = parseInt(customDays, 10);
        return n > 0 ? n : null;
      }
      return cadenceOptions.find((c) => c.value === cadence)?.days ?? null;
    }
    if (type === "durable") {
      if (durablePreset === CUSTOM_VALUE) {
        const n = parseInt(customDays, 10);
        return n > 0 ? n : null;
      }
      return DURABLE_INTERVAL_PRESETS.find((p) => p.value === durablePreset)?.days ?? null;
    }
    return null; // consumable - not needed
  }

  const parsedPrice = price.trim() === "" ? null : Number(price);
  const priceValid = price.trim() === "" || (parsedPrice !== null && !Number.isNaN(parsedPrice) && parsedPrice >= 0);
  const intervalDays = resolvedIntervalDays();

  const canSave =
    name.trim().length > 0 &&
    anchorDate.length > 0 &&
    priceValid &&
    (type === "consumable" ||
      (intervalDays !== null &&
        (type === "durable" || (parsedPrice !== null && parsedPrice >= 0))));

  function handleSave() {
    if (!canSave) return;
    const base = { name: name.trim(), category, notes: notes.trim() || undefined, anchorDate };
    if (type === "consumable") {
      onSave({ type: "consumable", ...base, price: parsedPrice ?? undefined });
    } else if (type === "durable") {
      onSave({ type: "durable", ...base, intervalDays: intervalDays!, price: parsedPrice ?? undefined });
    } else {
      onSave({ type, ...base, intervalDays: intervalDays!, price: parsedPrice ?? 0 });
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
        aria-label="Add item"
        className="relative w-full max-w-md rounded-xl border border-border bg-popover p-5 duration-150 animate-in fade-in zoom-in-95"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[15px] font-medium text-foreground">Add item</h2>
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

          <Field label="Type">
            <div className="flex rounded-md border border-border p-0.5">
              {ITEM_TYPE_OPTIONS.map(({ value: t }) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={cn(
                    "flex flex-1 items-center justify-center gap-1.5 rounded-[5px] py-1.5 text-[12px] capitalize transition-colors",
                    type === t
                      ? "bg-card text-foreground"
                      : "text-muted-foreground hover:bg-card/50 hover:text-foreground",
                  )}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", TYPE_META[t].dotClass)} />
                  {t}
                </button>
              ))}
            </div>
          </Field>

          <Field label="Category">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground focus:border-accent focus:outline-none"
            >
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.name} className="bg-popover">
                  {c.name}
                </option>
              ))}
            </select>
          </Field>

          {/* Type-specific recurrence + anchor date + price - genuinely
              different per type, not one generic "interval" field. */}
          {(type === "subscription" || type === "obligation") && (
            <Field label="Cadence">
              <div className="flex gap-2">
                <select
                  value={cadence}
                  onChange={(e) => setCadence(e.target.value)}
                  className="w-full rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground focus:border-accent focus:outline-none"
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
                {cadence === CUSTOM_VALUE && (
                  <input
                    type="number"
                    min={1}
                    value={customDays}
                    onChange={(e) => setCustomDays(e.target.value)}
                    placeholder="Days"
                    className="w-24 rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
                  />
                )}
              </div>
            </Field>
          )}

          {type === "durable" && (
            <Field label="Replace every">
              <div className="flex gap-2">
                <select
                  value={durablePreset}
                  onChange={(e) => setDurablePreset(e.target.value)}
                  className="w-full rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground focus:border-accent focus:outline-none"
                >
                  {DURABLE_INTERVAL_PRESETS.map((p) => (
                    <option key={p.value} value={p.value} className="bg-popover">
                      {p.label}
                    </option>
                  ))}
                  <option value={CUSTOM_VALUE} className="bg-popover">
                    Custom
                  </option>
                </select>
                {durablePreset === CUSTOM_VALUE && (
                  <input
                    type="number"
                    min={1}
                    value={customDays}
                    onChange={(e) => setCustomDays(e.target.value)}
                    placeholder="Days"
                    className="w-24 rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
                  />
                )}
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

          <Field label="Notes (optional)">
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Anything worth remembering"
              className="w-full resize-none rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
            />
          </Field>

          <button
            type="button"
            disabled={!canSave}
            onClick={handleSave}
            className="mt-1 w-full rounded-md bg-accent py-2.5 text-[13px] font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            Save
          </button>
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
