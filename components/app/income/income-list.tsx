"use client";

import { useState } from "react";
import { ChevronRight, HandCoins, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPrice } from "@/lib/domain";
import type { IncomeSuggestion, ListedIncome } from "@/lib/income-api";
import { shortSchedule } from "@/lib/pay-schedule";
import { saveWithFeedback } from "@/lib/save";
import { useIncome } from "@/lib/use-income";
import { LoadError } from "@/components/app/load-error";
import { SettingsSection } from "@/components/app/settings/settings-list";
import { IncomeSheet, NEW_INCOME, paymentSummary, type IncomeSheetTarget } from "./income-sheet";

// The user's income as rows, what looks like more of it, and one sheet to
// add or edit. Lives in Settings › Income and in Flexible's setup sheet.
export function IncomeList() {
  const income = useIncome();
  const [target, setTarget] = useState<IncomeSheetTarget | null>(null);
  const { sources, suggestions, payments } = income;

  if (income.failed) return <LoadError title="Couldn't load your income" onRetry={income.retry} />;
  if (sources === null) return <Skeleton className="h-32 w-full rounded-xl" />;

  return (
    <div className="flex flex-col gap-8">
      <SettingsSection
        title="Your income"
        description={
          sources.length === 0 ? "Add when you get paid, and Flexible counts down to your next payday." : undefined
        }
      >
        {sources.map((source) => (
          <IncomeRow key={source.id} income={source} onOpen={() => setTarget({ kind: "edit", income: source })} />
        ))}
        <button
          type="button"
          onClick={() => setTarget({ kind: "new", draft: NEW_INCOME })}
          className="flex items-center gap-2 text-footnote font-medium text-accent outline-none transition-opacity hover:opacity-80 focus-visible:underline"
        >
          <Plus className="size-4" aria-hidden />
          Add income
        </button>
      </SettingsSection>

      {suggestions.length > 0 && (
        <SettingsSection title={sources.length === 0 ? "Is this your pay?" : "More income?"} description="Found in your recent payments.">
          {suggestions.map((s) => (
            <SuggestionRow
              key={s.series_ids.join()}
              suggestion={s}
              onReview={() => setTarget({ kind: "new", draft: s })}
              onDismiss={() => saveWithFeedback(() => income.dismiss(s), "Couldn't hide it")}
            />
          ))}
        </SettingsSection>
      )}

      <IncomeSheet
        target={target}
        payments={payments}
        onClose={() => setTarget(null)}
        onAdd={income.add}
        onUpdate={income.update}
        onRemove={income.remove}
      />
    </div>
  );
}

function IncomeRow({ income, onOpen }: { income: ListedIncome; onOpen: () => void }) {
  const from = income.payments[0];
  return (
    <button
      type="button"
      onClick={onOpen}
      className="-my-1 flex items-center gap-3 rounded-lg py-1 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <HandCoins className="size-4.5" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-footnote font-medium text-foreground">{income.name}</span>
        <span className="text-caption text-muted-foreground">{shortSchedule(income)}</span>
        {from && (
          <span className="truncate text-caption text-faint">
            From {from.payer} · about {formatPrice(from.typical_amount, from.currency)}
          </span>
        )}
      </span>
      <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
    </button>
  );
}

function SuggestionRow({
  suggestion,
  onReview,
  onDismiss,
}: {
  suggestion: IncomeSuggestion;
  onReview: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 @sm:flex-row @sm:items-center @sm:justify-between">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-footnote font-medium text-foreground">From {suggestion.payer}</span>
        <span className="text-caption text-muted-foreground">{shortSchedule(suggestion)}</span>
        <span className="text-caption text-faint">{paymentSummary({ ...suggestion, series_id: "", income_id: null })}</span>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          Not this one
        </Button>
        <Button size="sm" onClick={onReview}>
          Add
        </Button>
      </div>
    </div>
  );
}
