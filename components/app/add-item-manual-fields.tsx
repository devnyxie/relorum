"use client";

import { DurationInput, DurationRangeInput } from "./duration-input";
import { type ItemType } from "@/lib/domain";
import {
  CUSTOM_INTERVAL_VALUE as CUSTOM_VALUE,
  OBLIGATION_CADENCES,
  SUBSCRIPTION_CADENCES,
} from "@/lib/items-api";
import { Field } from "./item-form-field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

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
          <Field label="Cadence" htmlFor="item-cadence">
            <div className="flex gap-2">
              <NativeSelect
                id="item-cadence"
                className="w-full"
                value={cadence}
                onChange={(e) => onChange({ cadence: e.target.value })}
              >
                {cadenceOptions.map((c) => (
                  <NativeSelectOption key={c.value} value={c.value}>
                    {c.label}
                  </NativeSelectOption>
                ))}
                <NativeSelectOption value={CUSTOM_VALUE}>Custom</NativeSelectOption>
              </NativeSelect>
              {cadence === CUSTOM_VALUE && (
                <DurationInput
                  label="Custom interval"
                  value={customDays}
                  onChange={(customDays) => onChange({ customDays })}
                  placeholder="Every…"
                />
              )}
            </div>
          </Field>
        )}

        {isStockType && (
          <Field label={type === "consumable" ? "Refill range" : "Replace range"} error={rangeError}>
            <DurationRangeInput
              min={rangeMinDays}
              max={rangeMaxDays}
              onChange={({ min, max }) => onChange({ rangeMinDays: min, rangeMaxDays: max })}
              minLabel="Shortest interval"
              maxLabel="Longest interval"
            />
          </Field>
        )}

        <Field
          htmlFor="item-anchor-date"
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
          <Input
            id="item-anchor-date"
            type="date"
            value={anchorDate}
            onChange={(e) => onChange({ anchorDate: e.target.value })}
          />
        </Field>

        <Field
          htmlFor="item-price"
          label={
            type === "obligation" ? "Amount" : type === "consumable" || type === "durable" ? "Price (optional)" : "Price"
          }
          error={priceError}
        >
          <InputGroup>
            <InputGroupAddon>
              <InputGroupText className="rounded-full bg-accent/15 px-2 py-0.5 text-caption2 font-medium text-accent">
                {currency}
              </InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              id="item-price"
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              aria-invalid={priceError ? true : undefined}
              value={price}
              onChange={(e) => onChange({ price: e.target.value })}
              placeholder="0.00"
            />
          </InputGroup>
        </Field>
      </div>

      <Field label="Page (optional)" htmlFor="item-page">
        <Textarea
          id="item-page"
          value={page}
          onChange={(e) => onChange({ page: e.target.value })}
          rows={2}
          placeholder="Anything worth remembering - supports markdown"
          className="resize-none"
        />
      </Field>
    </>
  );
}
