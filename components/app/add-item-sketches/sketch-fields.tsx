"use client";

import { type ItemType } from "@/lib/domain";
import { CADENCE_PRESETS, formatInterval, presetForDays } from "@/lib/interval";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Field } from "../item-form-field";
import { MoneyAddon } from "../money-addon";
import { KIND_COPY, SKETCH_CURRENCY, type SketchDraft } from "./sketch-domain";

export function kindTint(kind: ItemType, percent: number): string {
  return `color-mix(in oklab, var(--type-${kind}) ${percent}%, transparent)`;
}

export function KindGlyph({ kind, className }: { kind: ItemType; className?: string }) {
  const Icon = KIND_COPY[kind].icon;
  return (
    <span
      className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", className)}
      style={{ backgroundColor: kindTint(kind, 16), color: `var(--type-${kind})` }}
    >
      <Icon className="size-4.5" />
    </span>
  );
}

export function AmountInput({ id, value, onChange }: { id?: string; value: string; onChange: (value: string) => void }) {
  return (
    <InputGroup>
      <MoneyAddon currency={SKETCH_CURRENCY} />
      <InputGroupInput
        id={id}
        type="number"
        inputMode="decimal"
        min={0}
        step="0.01"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </InputGroup>
  );
}

export function CadenceSelect({ id, days, onChange }: { id?: string; days: number; onChange: (days: number) => void }) {
  const preset = presetForDays(days);
  return (
    <NativeSelect className="w-full" id={id} value={preset?.value ?? "custom"} onChange={(e) => {
      const next = CADENCE_PRESETS.find((p) => p.value === e.target.value);
      if (next) onChange(next.days);
    }}>
      {CADENCE_PRESETS.map((p) => (
        <NativeSelectOption key={p.value} value={p.value}>
          {p.label}
        </NativeSelectOption>
      ))}
      {!preset && <NativeSelectOption value="custom">{formatInterval(days)}</NativeSelectOption>}
    </NativeSelect>
  );
}

export function RangeInputs({ idPrefix, draft, onChange }: { idPrefix: string; draft: SketchDraft; onChange: (patch: Partial<SketchDraft>) => void }) {
  return (
    <div className="flex items-center gap-2">
      <Input
        id={`${idPrefix}-min`}
        aria-label="Shortest, in days"
        type="number"
        min={1}
        value={draft.rangeMin}
        onChange={(e) => onChange({ rangeMin: Number(e.target.value) })}
      />
      <span className="text-footnote text-muted-foreground">to</span>
      <Input
        id={`${idPrefix}-max`}
        aria-label="Longest, in days"
        type="number"
        min={1}
        value={draft.rangeMax}
        onChange={(e) => onChange({ rangeMax: Number(e.target.value) })}
      />
      <span className="text-footnote text-muted-foreground">days</span>
    </div>
  );
}

// The schedule and price fields shared by the form-style concepts. Which ones show follows the kind.
export function ScheduleFields({ idPrefix, draft, onChange }: { idPrefix: string; draft: SketchDraft; onChange: (patch: Partial<SketchDraft>) => void }) {
  const copy = KIND_COPY[draft.kind];
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={copy.dateLabel} htmlFor={`${idPrefix}-date`}>
        <Input id={`${idPrefix}-date`} type="date" value={draft.date} onChange={(e) => onChange({ date: e.target.value })} />
      </Field>
      <Field label="Amount" htmlFor={`${idPrefix}-amount`}>
        <AmountInput id={`${idPrefix}-amount`} value={draft.amount} onChange={(amount) => onChange({ amount })} />
      </Field>
      {copy.shape === "cadence" ? (
        <Field label="Repeats" htmlFor={`${idPrefix}-cadence`}>
          <CadenceSelect id={`${idPrefix}-cadence`} days={draft.intervalDays} onChange={(intervalDays) => onChange({ intervalDays })} />
        </Field>
      ) : (
        <Field label="Lasts about" htmlFor={`${idPrefix}-min`}>
          <RangeInputs idPrefix={idPrefix} draft={draft} onChange={onChange} />
        </Field>
      )}
    </div>
  );
}
