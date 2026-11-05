"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPrice, shortDate } from "@/lib/domain";
import type { IncomeSource, IncomeSourceInput, IncomeSuggestion } from "@/lib/income-api";
import {
  choiceOf,
  describeSchedule,
  PAY_DAYS,
  SCHEDULE_CHOICES,
  WEEKEND_CHOICES,
  withChoice,
  type ScheduleChoice,
} from "@/lib/pay-schedule";
import { saveWithFeedback, useSerialSave } from "@/lib/save";
import { useIncome } from "@/lib/use-income";
import { cn } from "@/lib/utils";
import { AutosaveInput } from "./autosave-field";
import { DateField } from "./date-field";
import { DayOfMonthField } from "./day-of-month-field";
import { LoadError } from "./load-error";
import { SettingsRow, SettingsSection } from "./settings/settings-list";

const NEW_SOURCE: IncomeSourceInput = {
  name: "Salary",
  schedule: "monthly",
  day_of_month: 28,
  every_days: null,
  anchor_date: null,
  weekend_rule: "friday_before",
  series_ids: [],
};

// When the user gets paid. Offers what past credits suggest first, so most
// people confirm instead of filling in; confirmed income edits in place.
export function IncomeSetup() {
  const { sources, suggestions, failed, retry, add, update, remove } = useIncome();
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);

  if (failed) return <LoadError title="Couldn't load your income" onRetry={retry} />;
  if (sources === null) return <Skeleton className="h-40 w-full rounded-xl" />;

  const offered = suggestions.filter((s) => !dismissed.includes(s.series_ids.join()));
  const suggestion = sources.length === 0 ? offered[0] : undefined;

  return (
    <div className="flex flex-col gap-8">
      {sources.map((source) => (
        <SourceEditor key={source.id} source={source} onSave={update} onRemove={() => remove(source.id)} />
      ))}

      {suggestion && !adding && (
        <SuggestionCard
          suggestion={suggestion}
          onConfirm={() => saveWithFeedback(() => add(suggestion))}
          onDismiss={() => setDismissed((prev) => [...prev, suggestion.series_ids.join()])}
          onManual={() => setAdding(true)}
        />
      )}

      {(adding || (!suggestion && sources.length === 0)) && (
        <NewSourceForm
          onAdd={async (source) => {
            if (await saveWithFeedback(() => add(source))) setAdding(false);
          }}
          onCancel={sources.length > 0 || suggestion ? () => setAdding(false) : undefined}
        />
      )}

      {sources.length > 0 && !adding && (
        <div className="px-1">
          <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
            Add another income
          </Button>
        </div>
      )}
    </div>
  );
}

function SuggestionCard({
  suggestion,
  onConfirm,
  onDismiss,
  onManual,
}: {
  suggestion: IncomeSuggestion;
  onConfirm: () => void;
  onDismiss: () => void;
  onManual: () => void;
}) {
  return (
    <SettingsSection title="Is this your pay?" description="Found in your recent payments. Confirm it and Flexible works out the rest.">
      <div className="flex flex-col gap-1">
        <span className="truncate text-callout font-medium text-foreground">From {suggestion.payer}</span>
        <span className="text-footnote text-muted-foreground">{describeSchedule(suggestion)}</span>
        <span className="text-footnote text-muted-foreground">
          About {formatPrice(suggestion.typical_amount, suggestion.currency)} each time · last on{" "}
          {shortDate(suggestion.last_paid)} · {suggestion.paid_count} payments so far
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={onConfirm}>
          Yes, that's my pay
        </Button>
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          Not this one
        </Button>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={onManual}>
          Set it up myself
        </Button>
      </div>
    </SettingsSection>
  );
}

function NewSourceForm({
  onAdd,
  onCancel,
}: {
  onAdd: (source: IncomeSourceInput) => Promise<void>;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState(NEW_SOURCE);
  const [busy, setBusy] = useState(false);
  return (
    <SettingsSection title="When do you get paid?" description="Flexible counts down to your next payday.">
      <ScheduleRows source={draft} onChange={setDraft} />
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onAdd(draft);
            setBusy(false);
          }}
        >
          Add
        </Button>
      </div>
    </SettingsSection>
  );
}

// A confirmed income: every change saves on its own.
function SourceEditor({
  source,
  onSave,
  onRemove,
}: {
  source: IncomeSource;
  onSave: (source: IncomeSource) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const [shown, setShown] = useState(source);
  const { queue } = useSerialSave(onSave);
  const change = (next: IncomeSource) => {
    setShown(next);
    queue(next);
  };

  return (
    <SettingsSection
      title={shown.name}
      description={describeSchedule(shown)}
      action={
        <Button size="sm" variant="ghost" onClick={() => saveWithFeedback(onRemove, "Couldn't remove it")}>
          Remove
        </Button>
      }
    >
      <SettingsRow label="Name">
        <AutosaveInput
          aria-label="Income name"
          className="w-56"
          value={shown.name}
          maxLength={60}
          onSave={async (name) => {
            const next = { ...shown, name };
            setShown(next);
            await onSave(next);
          }}
        />
      </SettingsRow>
      <ScheduleRows source={shown} onChange={change} />
    </SettingsSection>
  );
}

// The schedule's own rows, for a draft or a saved income alike.
function ScheduleRows<T extends IncomeSourceInput>({ source, onChange }: { source: T; onChange: (next: T) => void }) {
  const choice = choiceOf(source);
  return (
    <>
      <div className="flex flex-col gap-2">
        <span className="text-footnote text-foreground">Payday</span>
        <ScheduleList value={choice} onChange={(next) => onChange(withChoice(source, next))} />
      </div>

      {choice === "monthly" && (
        <SettingsRow label="Day of the month" description="In a shorter month, its last day.">
          <DayOfMonthField
            ariaLabel="Day of the month"
            value={source.day_of_month ?? 1}
            days={PAY_DAYS}
            hint="Past the end of a shorter month, it's that month's last day."
            onChange={(day) => onChange({ ...source, day_of_month: day })}
            className="w-48"
          />
        </SettingsRow>
      )}

      {(choice === "weekly" || choice === "fortnightly") && (
        <SettingsRow label="A recent payday" description="Every payday counts on from it.">
          <DateField
            ariaLabel="A recent payday"
            value={source.anchor_date ?? ""}
            onChange={(iso) => onChange({ ...source, anchor_date: iso })}
            className="w-48"
          />
        </SettingsRow>
      )}

      {(choice === "monthly" || choice === "weekly" || choice === "fortnightly") && (
        <div className="flex flex-col gap-2">
          <span className="text-footnote text-foreground">When payday falls on a weekend</span>
          <SegmentedControl
            ariaLabel="When payday falls on a weekend"
            value={source.weekend_rule}
            options={WEEKEND_CHOICES}
            onChange={(rule) => onChange({ ...source, weekend_rule: rule })}
          />
        </div>
      )}

      {choice === "irregular" && (
        <p className="text-footnote leading-relaxed text-muted-foreground">
          Flexible expects your next payment no sooner than a month after the last one, or after your longest wait
          so far, and plans for that.
        </p>
      )}
    </>
  );
}

function ScheduleList({ value, onChange }: { value: ScheduleChoice; onChange: (next: ScheduleChoice) => void }) {
  return (
    <div role="radiogroup" aria-label="Payday" className="flex flex-col overflow-hidden rounded-lg bg-muted/50">
      {SCHEDULE_CHOICES.map((option) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={checked}
            onClick={() => !checked && onChange(option.value)}
            className={cn(
              "flex min-h-10 items-center justify-between gap-3 px-3 text-left text-footnote outline-none transition-colors pointer-coarse:min-h-11 hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
              checked ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {option.label}
            {checked && <Check className="size-4 shrink-0 text-accent" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}
