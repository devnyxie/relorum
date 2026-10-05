"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { bestUnit, daysToUnit, unitToDays, type IntervalUnit } from "@/lib/interval";

const UNITS: IntervalUnit[] = ["days", "weeks", "months"];

function fromDays(days: string, unit: IntervalUnit): string {
  const n = parseFloat(days);
  return Number.isNaN(n) ? "" : String(Math.round(daysToUnit(n, unit) * 10) / 10);
}

// A number plus a days/weeks/months unit. Values travel as day-count strings,
// so callers keep their existing "days" state.
export function DurationInput({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (days: string) => void;
  label: string;
  placeholder?: string;
}) {
  const [unit, setUnit] = useState<IntervalUnit>(() => {
    const n = parseFloat(value);
    return Number.isNaN(n) ? "days" : bestUnit(n);
  });

  function emit(text: string, nextUnit: IntervalUnit) {
    const n = parseFloat(text);
    onChange(Number.isNaN(n) ? "" : String(unitToDays(n, nextUnit)));
  }

  return (
    <div className="flex min-w-0 gap-2">
      <Input
        type="number"
        min={1}
        step="any"
        inputMode="decimal"
        aria-label={label}
        value={fromDays(value, unit)}
        onChange={(e) => emit(e.target.value, unit)}
        placeholder={placeholder}
        className="min-w-0 flex-1"
      />
      <UnitSelect
        label={`${label} unit`}
        value={unit}
        onChange={(next) => {
          setUnit(next);
          emit(fromDays(value, unit), next);
        }}
      />
    </div>
  );
}

// Two day-count strings (low, high) sharing one unit.
export function DurationRangeInput({
  min,
  max,
  onChange,
  minLabel,
  maxLabel,
}: {
  min: string;
  max: string;
  onChange: (next: { min: string; max: string }) => void;
  minLabel: string;
  maxLabel: string;
}) {
  const [unit, setUnit] = useState<IntervalUnit>(() => {
    const n = parseFloat(max);
    return Number.isNaN(n) ? "days" : bestUnit(n);
  });

  function emit(next: { min: string; max: string }) {
    const toDaysText = (text: string) => {
      const n = parseFloat(text);
      return Number.isNaN(n) ? "" : String(unitToDays(n, unit));
    };
    onChange({ min: toDaysText(next.min), max: toDaysText(next.max) });
  }

  return (
    <div className="flex min-w-0 items-center gap-2">
      <Input
        type="number"
        min={1}
        step="any"
        inputMode="decimal"
        aria-label={minLabel}
        value={fromDays(min, unit)}
        onChange={(e) => emit({ min: e.target.value, max: fromDays(max, unit) })}
        placeholder="Low"
        className="min-w-0 flex-1"
      />
      <span className="shrink-0 text-caption text-muted-foreground">to</span>
      <Input
        type="number"
        min={1}
        step="any"
        inputMode="decimal"
        aria-label={maxLabel}
        value={fromDays(max, unit)}
        onChange={(e) => emit({ min: fromDays(min, unit), max: e.target.value })}
        placeholder="High"
        className="min-w-0 flex-1"
      />
      <UnitSelect
        label="Unit"
        value={unit}
        onChange={(next) => {
          const low = parseFloat(fromDays(min, unit));
          const high = parseFloat(fromDays(max, unit));
          setUnit(next);
          onChange({
            min: Number.isNaN(low) ? "" : String(unitToDays(low, next)),
            max: Number.isNaN(high) ? "" : String(unitToDays(high, next)),
          });
        }}
      />
    </div>
  );
}

function UnitSelect({ label, value, onChange }: { label: string; value: IntervalUnit; onChange: (u: IntervalUnit) => void }) {
  return (
    <NativeSelect
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as IntervalUnit)}
      className="w-28 shrink-0"
      data-base-ui-swipe-ignore
    >
      {UNITS.map((u) => (
        <NativeSelectOption key={u} value={u}>
          {u}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
