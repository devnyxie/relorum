"use client";

import { useState } from "react";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { updateFlexibleCushion } from "@/lib/auth-api";
import type { FlexibleSummary } from "@/lib/bank-api";
import { formatPrice } from "@/lib/domain";
import { saveWithFeedback } from "@/lib/save";
import { AutosaveInput } from "./autosave-field";
import { MoneyAddon } from "./money-addon";

type CushionMode = "auto" | "custom";

// Automatic saves when picked; Custom reveals the amount, which saves on
// blur.
export function CushionEditor({
  flexible,
  currency,
  onSaved,
}: {
  flexible: FlexibleSummary;
  currency: string;
  onSaved: () => Promise<void> | void;
}) {
  const savedMode: CushionMode = flexible.cushion_is_auto ? "auto" : "custom";
  const [mode, setMode] = useState<CushionMode>(savedMode);

  async function save(amount: number | null) {
    await updateFlexibleCushion(amount);
    await onSaved();
  }

  async function changeMode(next: CushionMode) {
    setMode(next);
    if (next === "auto" && savedMode !== "auto" && !(await saveWithFeedback(() => save(null)))) setMode(savedMode);
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 className="text-subhead font-semibold text-foreground">Safety cushion</h3>
        <p className="text-footnote leading-relaxed text-muted-foreground">
          Kept in your account in case a month costs more than usual.
        </p>
      </div>

      <SegmentedControl
        value={mode}
        onChange={changeMode}
        ariaLabel="Safety cushion"
        options={[
          { value: "auto", label: "Automatic" },
          { value: "custom", label: "Custom" },
        ]}
      />

      {mode === "auto" ? (
        <p className="text-footnote text-muted-foreground">
          {Math.round(flexible.auto_cushion_share * 100)}% of what you usually spend in a month, now{" "}
          <span className="font-medium text-foreground">
            {formatPrice(parseFloat(flexible.auto_cushion), currency)}
          </span>
          .
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cushion-amount" className="text-footnote text-muted-foreground">
            Amount to keep
          </Label>
          <InputGroup>
            <MoneyAddon currency={currency} />
            <AutosaveInput
              as={InputGroupInput}
              id="cushion-amount"
              value={savedMode === "custom" ? String(parseFloat(flexible.cushion)) : ""}
              numeric="decimal"
              placeholder="0"
              parse={(raw) => {
                const amount = Number(raw.trim());
                return raw.trim() === "" || !Number.isFinite(amount) || amount < 0 ? null : String(amount);
              }}
              onSave={(amount) => save(Number(amount))}
            />
          </InputGroup>
        </div>
      )}
    </section>
  );
}
