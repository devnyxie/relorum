"use client";

import { ChevronDown } from "lucide-react";
import { type ItemType } from "@/lib/domain";
import {
  CUSTOM_INTERVAL_VALUE as CUSTOM_VALUE,
  OBLIGATION_CADENCES,
  SUBSCRIPTION_CADENCES,
} from "@/lib/items-api";
import { Field } from "./item-form-field";

// The schedule/cost panel + page - the part of the add-item form that's
// genuinely manual-only (Name/Type/Category are shared with the
// series-linked reduced view too, see add-item-modal.tsx). Recurrence is
// genuinely different per type - consumable/durable take a min/max day
// "stock range" estimate (a gauge learned/recalibrated over time, see
// server/items.go's recomputeStockStats), never a single fixed number;
// subscription/obligation ask for an explicit cadence preset.

export interface ManualFieldsState {
  type: ItemType;
  category: string;
  page: string;
  anchorDate: string;
  price: string;
  cadence: string;
  customDays: string;
  rangeMinDays: string;
  rangeMaxDays: string;
}

export function AddItemManualFields({
  state,
  onChange,
  currency,
  priceError,
  rangeError,
}: {
  state: ManualFieldsState;
  onChange: (patch: Partial<ManualFieldsState>) => void;
  currency: string;
  priceError?: string;
  rangeError?: string;
}) {
  const { type, page, anchorDate, price, cadence, customDays, rangeMinDays, rangeMaxDays } = state;
  const isStockType = type === "consumable" || type === "durable";
  const cadenceOptions = type === "obligation" ? OBLIGATION_CADENCES : SUBSCRIPTION_CADENCES;

  return (
    <>
      <div className="flex flex-col gap-3 rounded-lg border border-border/60 bg-card/30 p-3">
        {(type === "subscription" || type === "obligation") && (
          <Field label="Cadence">
            <div className="flex gap-2">
              <div className="relative w-full">
                <select
                  value={cadence}
                  onChange={(e) => onChange({ cadence: e.target.value })}
                  className="w-full appearance-none rounded-md border border-border bg-card px-3 py-2 pr-9 text-footnote text-foreground transition-colors focus:border-accent focus:outline-none"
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
                  onChange={(e) => onChange({ customDays: e.target.value })}
                  placeholder="Days"
                  className="w-24 shrink-0 rounded-md border border-border bg-card px-3 py-2 text-footnote text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
                />
              )}
            </div>
          </Field>
        )}

        {isStockType && (
          <Field label={type === "consumable" ? "Refill range" : "Replace range"} error={rangeError}>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                value={rangeMinDays}
                onChange={(e) => onChange({ rangeMinDays: e.target.value })}
                placeholder="Low"
                className="w-full rounded-md border border-border bg-card px-3 py-2 text-footnote text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
              />
              <span className="shrink-0 text-caption text-faint">to</span>
              <input
                type="number"
                min={1}
                value={rangeMaxDays}
                onChange={(e) => onChange({ rangeMaxDays: e.target.value })}
                placeholder="High"
                className="w-full rounded-md border border-border bg-card px-3 py-2 text-footnote text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
              />
              <span className="shrink-0 text-caption text-faint">days</span>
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
            onChange={(e) => onChange({ anchorDate: e.target.value })}
            className="w-full rounded-md border border-border bg-card px-3 py-2 text-footnote text-foreground focus:border-accent focus:outline-none"
          />
        </Field>

        <Field
          label={
            type === "obligation" ? "Amount" : type === "consumable" || type === "durable" ? "Price (optional)" : "Price"
          }
          error={priceError}
        >
          <div className="flex items-center gap-2 rounded-md border border-border bg-card pl-3 focus-within:border-accent">
            <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-caption2 font-medium text-accent">
              {currency}
            </span>
            <input
              type="number"
              min={0}
              step="0.01"
              value={price}
              onChange={(e) => onChange({ price: e.target.value })}
              placeholder="0.00"
              className="w-full bg-transparent py-2 pr-3 text-footnote text-foreground placeholder:text-faint focus:outline-none"
            />
          </div>
        </Field>
      </div>

      <Field label="Page (optional)">
        <textarea
          value={page}
          onChange={(e) => onChange({ page: e.target.value })}
          rows={2}
          placeholder="Anything worth remembering - supports markdown"
          className="w-full resize-none rounded-md border border-border bg-card px-3 py-2 text-footnote text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
        />
      </Field>
    </>
  );
}
