"use client";

import { AnimatedNumber } from "./animated-number";
import { useState } from "react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ItemDetailSheet } from "@/components/app/item-detail-sheet";
import { SheetToolbar, useScrolled } from "@/components/app/sheet-toolbar";
import { updateFlexibleCushion } from "@/lib/auth-api";
import type { FlexibleSummary } from "@/lib/bank-api";
import { formatPrice } from "@/lib/domain";

type CushionMode = "auto" | "custom";

export function FlexibleSheet({
  open,
  flexible,
  currency,
  onClose,
  onCushionSaved,
}: {
  open: boolean;
  flexible: FlexibleSummary;
  currency: string;
  onClose: () => void;
  onCushionSaved: () => Promise<void> | void;
}) {
  const lowest = parseFloat(flexible.lowest_balance);
  const goals = parseFloat(flexible.goals_reserve);
  const cushion = parseFloat(flexible.cushion);
  const readyNow = parseFloat(flexible.ready_now);
  const monthlyExtra = flexible.monthly_extra === null ? null : parseFloat(flexible.monthly_extra);

  const { scrolled, onScroll } = useScrolled();
  const window = flexible.history_days >= 90 ? "in the last 3 months" : `in the last ${flexible.history_days} days`;
  const fullyHeldBack = readyNow === 0;

  return (
    <ItemDetailSheet open={open} onOpenChange={(open) => !open && onClose()} title="Flexible">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto" onScroll={onScroll}>
        <SheetToolbar
          scrolled={scrolled}
          onClose={onClose}
          leading={<span className="pl-2 text-footnote text-muted-foreground">Flexible</span>}
        />
        <div className="mx-auto flex w-full max-w-xl flex-col gap-7 px-5 pb-8 pt-4 md:px-8">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-display font-semibold leading-tight tracking-tight tabular-nums text-foreground">
                <AnimatedNumber value={readyNow} currency={currency} delay={0.15} />
              </span>
              <p className="text-footnote leading-relaxed text-muted-foreground">
                Money you can move to a goal or savings without running short before your next payday.
              </p>
            </div>
          </div>

          <section className="flex flex-col gap-3">
            <h3 className="text-subhead font-semibold text-foreground">How we got here</h3>
            <p className="text-footnote leading-relaxed text-muted-foreground">
              Your balance hasn&apos;t dropped below{" "}
              <span className="font-medium text-foreground">{formatPrice(lowest, currency)}</span> {window}.
              {fullyHeldBack && " Everything is already set aside."}
            </p>
            <AllocationBar lowest={lowest} goals={goals} cushion={cushion} />
            <div className="flex flex-col gap-2 text-footnote">
              {goals > 0 && (
                <LegendRow color="var(--goals)" label="Kept for your goals" value={formatPrice(goals, currency)} />
              )}
              <LegendRow color="var(--expected-spend)" label="Safety cushion" value={formatPrice(cushion, currency)} />
              <LegendRow color="var(--type-consumable)" label="Ready to move" value={formatPrice(readyNow, currency)} />
            </div>
          </section>

          {monthlyExtra !== null && (
            <section className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-subhead font-semibold text-foreground">Growth</h3>
                <span
                  className={`text-subhead font-semibold tabular-nums ${
                    monthlyExtra > 0 ? "text-type-consumable" : "text-muted-foreground"
                  }`}
                >
                  {monthlyExtra > 0 ? `about ${formatPrice(monthlyExtra, currency)} a month` : "None right now"}
                </span>
              </div>
              <p className="text-footnote leading-relaxed text-muted-foreground">
                {flexible.lowest_is_dropping
                  ? "Your balance's lowest point is lower than a month ago."
                  : monthlyExtra > 0
                    ? `Your balance's lowest point is ${formatPrice(monthlyExtra, currency)} higher than a month ago, so this amount should keep rising.`
                    : "Your balance's lowest point is about the same as a month ago."}
              </p>
            </section>
          )}

          <CushionEditor flexible={flexible} currency={currency} onSaved={onCushionSaved} />
        </div>
      </div>
    </ItemDetailSheet>
  );
}

function AllocationBar({ lowest, goals, cushion }: { lowest: number; goals: number; cushion: number }) {
  if (lowest <= 0) return null;
  const goalsShare = Math.min(goals, lowest);
  const cushionShare = Math.min(cushion, lowest - goalsShare);
  const ready = Math.max(0, lowest - goalsShare - cushionShare);
  const pct = (n: number) => `${(n / lowest) * 100}%`;
  const segments = [
    { value: goalsShare, color: "var(--goals)" },
    { value: cushionShare, color: "var(--expected-spend)" },
    { value: ready, color: "var(--type-consumable)" },
  ].filter((seg) => seg.value > 0);

  return (
    <div className="flex h-3 w-full overflow-hidden rounded-full bg-foreground/10" aria-hidden>
      {segments.map((seg, i) => (
        <motion.div
          key={seg.color}
          className="h-full"
          style={{ backgroundColor: seg.color }}
          initial={{ width: 0 }}
          animate={{ width: pct(seg.value) }}
          transition={{ duration: 0.6, delay: 0.2 + i * 0.12, ease: [0.22, 1, 0.36, 1] }}
        />
      ))}
    </div>
  );
}

function LegendRow({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-2 text-muted-foreground">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
        {label}
      </span>
      <span className="font-medium tabular-nums text-foreground">{value}</span>
    </div>
  );
}

function CushionEditor({
  flexible,
  currency,
  onSaved,
}: {
  flexible: FlexibleSummary;
  currency: string;
  onSaved: () => Promise<void> | void;
}) {
  const savedMode: CushionMode = flexible.cushion_is_auto ? "auto" : "custom";
  const savedValue = flexible.cushion_is_auto ? "" : String(parseFloat(flexible.cushion));
  const [mode, setMode] = useState<CushionMode>(savedMode);
  const [value, setValue] = useState(savedValue);
  const [saving, setSaving] = useState(false);

  const amount = value.trim() === "" ? NaN : Number(value);
  const customValid = Number.isFinite(amount) && amount >= 0;
  const changed = mode !== savedMode || (mode === "custom" && value !== savedValue);
  const canSave = changed && (mode === "auto" || customValid) && !saving;

  async function save() {
    setSaving(true);
    try {
      await updateFlexibleCushion(mode === "auto" ? null : amount);
      await onSaved();
      toast.success("Cushion saved");
    } catch {
      toast.error("Couldn't save the cushion");
    } finally {
      setSaving(false);
    }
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
        onChange={setMode}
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
            <InputGroupAddon>
              <InputGroupText>{currency}</InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              id="cushion-amount"
              type="number"
              inputMode="decimal"
              min={0}
              step="1"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="0"
            />
          </InputGroup>
          {value.trim() !== "" && !customValid && (
            <span className="text-caption text-destructive">Enter zero or more</span>
          )}
        </div>
      )}

      <Button size="lg" onClick={save} disabled={!canSave} className="h-11">
        {saving ? "Saving..." : "Save cushion"}
      </Button>
    </section>
  );
}
