"use client";

import { useState } from "react";
import { Loader2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { formatPrice, shortDate } from "@/lib/domain";
import type { IncomePayment, IncomeSource, IncomeSourceInput, ListedIncome } from "@/lib/income-api";
import { choiceOf, PAY_DAYS, SCHEDULE_CHOICES, WEEKEND_CHOICES, withChoice, type ScheduleChoice } from "@/lib/pay-schedule";
import { saveWithFeedback, useSerialSave } from "@/lib/save";
import { useConfirm } from "@/lib/use-confirm";
import { DateField } from "@/components/app/date-field";
import { DayOfMonthField } from "@/components/app/day-of-month-field";
import { DetailSheet } from "@/components/app/detail-sheet";
import { SheetToolbar, useScrolled } from "@/components/app/sheet-toolbar";
import { SettingsRow, SettingsSection } from "@/components/app/settings/settings-list";

export const NEW_INCOME: IncomeSourceInput = {
  name: "Salary",
  schedule: "monthly",
  day_of_month: 28,
  every_days: null,
  anchor_date: null,
  weekend_rule: "friday_before",
  series_ids: [],
};

// What the sheet is open on: a saved income, which saves as it changes, or
// a draft that's added with its button.
export type IncomeSheetTarget = { kind: "edit"; income: ListedIncome } | { kind: "new"; draft: IncomeSourceInput };

export function IncomeSheet({
  target,
  payments,
  onClose,
  onAdd,
  onUpdate,
  onRemove,
}: {
  target: IncomeSheetTarget | null;
  // Every recurring payment in an income can come from.
  payments: IncomePayment[];
  onClose: () => void;
  onAdd: (source: IncomeSourceInput) => Promise<unknown>;
  onUpdate: (source: IncomeSource) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  // Kept through the exit animation.
  const [shown, setShown] = useState(target);
  if (target && target !== shown) setShown(target);

  return (
    <DetailSheet open={target !== null} onOpenChange={(open) => !open && onClose()} title="Income">
      {shown && (
        <IncomeSheetBody
          key={shown.kind === "edit" ? shown.income.id : "new"}
          target={shown}
          payments={payments}
          onClose={onClose}
          onAdd={onAdd}
          onUpdate={onUpdate}
          onRemove={onRemove}
        />
      )}
    </DetailSheet>
  );
}

function IncomeSheetBody({
  target,
  payments,
  onClose,
  onAdd,
  onUpdate,
  onRemove,
}: {
  target: IncomeSheetTarget;
  payments: IncomePayment[];
  onClose: () => void;
  onAdd: (source: IncomeSourceInput) => Promise<unknown>;
  onUpdate: (source: IncomeSource) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  const editing = target.kind === "edit" ? target.income : null;
  const [source, setSource] = useState<IncomeSourceInput>(editing ?? (target.kind === "new" ? target.draft : NEW_INCOME));
  const [adding, setAdding] = useState(false);
  const { scrolled, onScroll } = useScrolled();
  const { confirm, dialog } = useConfirm();
  const { queue } = useSerialSave(async (next: IncomeSourceInput) => {
    if (editing) await onUpdate({ ...next, id: editing.id });
  });

  function change(next: IncomeSourceInput) {
    if (editing && next.name.trim() === "") return;
    setSource(next);
    if (editing) queue(next);
  }

  async function remove() {
    if (!editing) return;
    const ok = await confirm({
      title: `Delete ${editing.name}?`,
      description: "Flexible stops counting down to this payday. Your transactions stay as they are.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (ok && (await saveWithFeedback(() => onRemove(editing.id), "Couldn't delete it"))) onClose();
  }

  async function add() {
    if (source.name.trim() === "") return;
    setAdding(true);
    const ok = await saveWithFeedback(() => onAdd(source), "Couldn't add it");
    setAdding(false);
    if (ok) onClose();
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto" onScroll={onScroll}>
      {dialog}
      <SheetToolbar
        scrolled={scrolled}
        onClose={onClose}
        leading={<span className="pl-2 text-footnote text-muted-foreground">{editing ? "Income" : "New income"}</span>}
        menu={
          editing && (
            <DropdownMenuItem variant="destructive" onClick={remove}>
              <Trash2 />
              Delete income
            </DropdownMenuItem>
          )
        }
      />
      <div className="mx-auto flex w-full max-w-xl flex-col gap-7 px-5 pb-8 pt-2 md:px-8">
        <ScheduleFields source={source} onChange={change} />
        <SourcePayments
          linked={source.series_ids}
          incomeId={editing?.id ?? null}
          payments={editing ? [...editing.payments, ...payments] : payments}
          onChange={(series_ids) => change({ ...source, series_ids })}
        />
        {!editing && (
          <Button size="action" className="justify-center" onClick={add} disabled={adding || source.name.trim() === ""}>
            {adding && <Loader2 className="animate-spin" />}
            Add income
          </Button>
        )}
      </div>
    </div>
  );
}

function ScheduleFields({ source, onChange }: { source: IncomeSourceInput; onChange: (next: IncomeSourceInput) => void }) {
  const choice = choiceOf(source);
  const [name, setName] = useState(source.name);
  // Switching payday kind and back keeps the day or date picked before.
  const [remembered, setRemembered] = useState({ day_of_month: source.day_of_month, anchor_date: source.anchor_date });
  const switchTo = (next: ScheduleChoice) => {
    const kept = {
      day_of_month: source.day_of_month ?? remembered.day_of_month,
      anchor_date: source.anchor_date ?? remembered.anchor_date,
    };
    setRemembered(kept);
    onChange(withChoice({ ...source, ...kept }, next));
  };
  const commitName = () => {
    const trimmed = name.trim().slice(0, 60);
    if (trimmed === "") return setName(source.name);
    setName(trimmed);
    if (trimmed !== source.name) onChange({ ...source, name: trimmed });
  };

  return (
    <SettingsSection
      footer={
        choice === "irregular"
          ? "Flexible expects the next payment no sooner than a month after the last one, or after your longest wait so far."
          : "Flexible counts down to this day."
      }
    >
      <SettingsRow label="Name">
        <Input
          aria-label="Income name"
          className="@sm:w-56"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </SettingsRow>
      <SettingsRow label="Payday">
        <Select
          ariaLabel="Payday"
          className="@sm:w-56"
          value={choice}
          options={SCHEDULE_CHOICES}
          onChange={switchTo}
        />
      </SettingsRow>
      {choice === "monthly" && (
        <SettingsRow label="Day of the month" description="In a shorter month, its last day.">
          <DayOfMonthField
            ariaLabel="Day of the month"
            value={source.day_of_month ?? 1}
            days={PAY_DAYS}
            hint="Past the end of a shorter month, it's that month's last day."
            onChange={(day) => onChange({ ...source, day_of_month: day })}
            className="@sm:w-56"
          />
        </SettingsRow>
      )}
      {(choice === "weekly" || choice === "fortnightly") && (
        <SettingsRow label="A recent payday" description="Every payday counts on from it.">
          <DateField
            ariaLabel="A recent payday"
            value={source.anchor_date ?? ""}
            onChange={(iso) => iso && onChange({ ...source, anchor_date: iso })}
            className="w-full @sm:w-56"
          />
        </SettingsRow>
      )}
      {choice !== "irregular" && choice !== "last_working_day" && (
        <SettingsRow label="On a weekend" description="When payday is a Saturday or Sunday.">
          <Select
            ariaLabel="When payday falls on a weekend"
            className="@sm:w-56"
            value={source.weekend_rule}
            options={WEEKEND_CHOICES}
            onChange={(weekend_rule) => onChange({ ...source, weekend_rule })}
          />
        </SettingsRow>
      )}
    </SettingsSection>
  );
}

// The recurring payments that are this income: shown with what they
// brought in, and changed by adding or unlinking one.
function SourcePayments({
  linked,
  incomeId,
  payments,
  onChange,
}: {
  linked: string[];
  incomeId: string | null;
  payments: IncomePayment[];
  onChange: (seriesIds: string[]) => void;
}) {
  const bySeries = new Map(payments.map((p) => [p.series_id, p]));
  const available = [...bySeries.values()].filter((p) => !linked.includes(p.series_id) && (p.income_id === null || p.income_id === incomeId));
  if (linked.length === 0 && available.length === 0) return null;

  return (
    <SettingsSection
      title="Comes from"
      footer={
        linked.length === 0
          ? "Without a payment picked, the biggest money in around each payday counts as this pay."
          : "Money in from these counts as this pay, even if your bank renames the payer."
      }
    >
      {linked.map((id) => {
        const p = bySeries.get(id);
        return (
          <SettingsRow
            key={id}
            label={p?.payer ?? "A recurring payment"}
            description={p ? paymentSummary(p) : "No payments in the last few months"}
          >
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Unlink ${p?.payer ?? "this payment"}`}
              onClick={() => onChange(linked.filter((s) => s !== id))}
            >
              <X />
            </Button>
          </SettingsRow>
        );
      })}
      {available.length > 0 && (
        <SettingsRow label={linked.length === 0 ? "Payment" : "Add another"}>
          <Select
            ariaLabel="Add a payment it comes from"
            className="@sm:w-56"
            value=""
            placeholder={linked.length === 0 ? "Pick a payment" : "Add a payment"}
            options={available.map((p) => ({
              value: p.series_id,
              label: `${p.payer} · about ${formatPrice(p.typical_amount, p.currency)}`,
            }))}
            onChange={(id) => onChange([...linked, id])}
          />
        </SettingsRow>
      )}
    </SettingsSection>
  );
}

export function paymentSummary(p: IncomePayment): string {
  return `About ${formatPrice(p.typical_amount, p.currency)} · last on ${shortDate(p.last_paid)} · ${p.paid_count} ${p.paid_count === 1 ? "payment" : "payments"}`;
}
