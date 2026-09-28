"use client";

import { formatPrice } from "@/lib/domain";
import { Field } from "./item-form-field";

export const DAY_OPTIONS = Array.from({ length: 28 }, (_, i) => i + 1);

export type ScheduleMode = "off" | "fixed" | "auto";

// The auto-save mode select + whatever it reveals, as one grouped card
// (iOS Settings' own shape for a control plus the rows it governs). Only
// used at goal creation now (goal-form-modal.tsx) - the drawer
// (goal-detail-sheet.tsx) builds its own inline PropertyRow version of
// this once a goal already exists, since editing there is a set of
// independently click-to-edit properties, not one form to fill in.
// "Auto" only appears once a target + date make a pace computable
// (autoAvailable) - offering it with nothing to derive from would just
// be a dead end.
export function GoalScheduleFields({
  mode,
  onModeChange,
  autoAvailable,
  suggestedPace,
  currency,
  scheduleAmount,
  onScheduleAmountChange,
  amountWarning,
  scheduleDay,
  onScheduleDayChange,
  scheduleValid,
}: {
  mode: ScheduleMode;
  onModeChange: (mode: ScheduleMode) => void;
  autoAvailable: boolean;
  suggestedPace: number | null;
  currency: string;
  scheduleAmount: string;
  onScheduleAmountChange: (value: string) => void;
  amountWarning?: string;
  scheduleDay: number;
  onScheduleDayChange: (value: number) => void;
  scheduleValid: boolean;
}) {
  return (
    <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
      <div className="flex items-center justify-between gap-2 p-3 text-[13px] font-medium text-foreground">
        Auto-save monthly
        <select
          value={mode}
          onChange={(e) => onModeChange(e.target.value as ScheduleMode)}
          className="h-8 rounded-md border border-border bg-card px-2 text-[13px] text-foreground focus:border-accent focus:outline-none"
        >
          <option value="off">Off</option>
          <option value="fixed">On</option>
          {autoAvailable && <option value="auto">Auto</option>}
        </select>
      </div>
      {mode === "fixed" && (
        <div className="flex flex-col gap-2.5 p-3">
          <div className="grid grid-cols-2 gap-2">
            <Field
              label="Amount"
              error={scheduleAmount.trim() !== "" && !scheduleValid ? "Enter a valid amount" : undefined}
            >
              <input
                type="number"
                min={0}
                step="0.01"
                value={scheduleAmount}
                onChange={(e) => onScheduleAmountChange(e.target.value)}
                placeholder="Amount"
                className="h-9 w-full rounded-md border border-border bg-card px-2.5 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
              />
            </Field>
            <Field label="Day of month">
              <select
                value={scheduleDay}
                onChange={(e) => onScheduleDayChange(parseInt(e.target.value, 10))}
                className="h-9 w-full rounded-md border border-border bg-card px-2.5 text-[13px] text-foreground focus:border-accent focus:outline-none"
              >
                {DAY_OPTIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {/* Advisory, never blocking - a custom amount that won't reach
              the target on time is the user's call to make, not an error
              (see goal-form-modal.tsx's own note on this). */}
          {amountWarning ? (
            <p className="text-[11px]" style={{ color: "var(--expected-spend)" }}>
              {amountWarning}
            </p>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              Shows up as an upcoming entry on the calendar before it happens, then a real
              deposit once the day arrives.
            </p>
          )}
        </div>
      )}
      {mode === "auto" && (
        <div className="flex flex-col gap-2.5 p-3">
          <Field label="Day of month">
            <select
              value={scheduleDay}
              onChange={(e) => onScheduleDayChange(parseInt(e.target.value, 10))}
              className="h-9 w-full rounded-md border border-border bg-card px-2.5 text-[13px] text-foreground focus:border-accent focus:outline-none"
            >
              {DAY_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </Field>
          <p className="text-[11px] text-muted-foreground">
            {suggestedPace != null
              ? `About ${formatPrice(suggestedPace, currency)} a month right now - recalculated automatically as you save or the date gets closer.`
              : "Recalculated automatically from your target and date."}
          </p>
        </div>
      )}
    </div>
  );
}
