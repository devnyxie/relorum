"use client";

import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { useState } from "react";
import { ChevronDown, Loader2, X } from "lucide-react";
import { type PaymentSeries } from "@/lib/bank-api";
import { usePaymentSeriesSuggestions } from "@/lib/use-payment-series-suggestions";
import { EDITABLE_CATEGORIES } from "@/lib/expense-categories";
import { formatPrice, shortDate } from "@/lib/domain";
import { Skeleton } from "@/components/ui/skeleton";

// The original card-per-suggestion view of the recurring-payment feed; the
// data and actions live in usePaymentSeriesSuggestions.
export function PaymentSeriesSuggestions({ refreshSignal }: { refreshSignal: number }) {
  const { loading, suggestions, dismissed, busyId, dismiss, restore, categorize, track } =
    usePaymentSeriesSuggestions(refreshSignal);
  const [showDismissed, setShowDismissed] = useState(false);
  const [categorizingId, setCategorizingId] = useState<string | null>(null);
  const [category, setCategory] = useState("");
  const [cleanName, setCleanName] = useState("");

  function startCategorizing(s: PaymentSeries) {
    setCategorizingId(s.id);
    setCategory(EDITABLE_CATEGORIES.includes(s.category as (typeof EDITABLE_CATEGORIES)[number]) ? s.category : "");
    setCleanName(s.displayName);
  }

  async function handleSaveCategory(id: string) {
    if (await categorize(id, { category, cleanName: cleanName.trim() || undefined })) setCategorizingId(null);
  }

  function startTracking(s: PaymentSeries) {
    setCategorizingId(null);
    track(s.id);
  }

  if (loading) return <SuggestionsSkeleton />;
  if (suggestions.length === 0 && dismissed.length === 0) return null;

  return (
    <div className="flex flex-col gap-2 animate-fade-in">
      {suggestions.length > 0 && (
        <h3 className="text-caption2 font-medium uppercase tracking-widest text-faint">
          Recurring payments we noticed
        </h3>
      )}
      {suggestions.map((s) => (
        <div
          key={s.id}
          className="flex flex-col gap-2 rounded-lg border border-border p-3 text-footnote"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-medium text-foreground">{s.displayName}</div>
              <div className="mt-0.5 text-caption text-muted-foreground">
                {s.amountVaries ? "~" : ""}
                {formatPrice(s.amountMean, s.currency)} · {s.occurrenceCount}×{" "}
                {shortDate(s.firstSeen)} – {shortDate(s.lastSeen)}
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Not now"
              onClick={() => dismiss(s.id)}
              disabled={busyId === s.id}
              className="-mr-1 -mt-1 shrink-0 text-muted-foreground"
            >
              <X />
            </Button>
          </div>

          {categorizingId === s.id ? (
            <div className="flex flex-col gap-2 border-t border-border pt-2">
              <Input
                aria-label="Name"
                value={cleanName}
                onChange={(e) => setCleanName(e.target.value)}
                placeholder="Name (e.g. Rent)"
              />
              <NativeSelect
                aria-label="Category"
                className="w-full"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <NativeSelectOption value="">Choose a category…</NativeSelectOption>
                {EDITABLE_CATEGORIES.map((c) => (
                  <NativeSelectOption key={c} value={c}>
                    {c}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={() => handleSaveCategory(s.id)} disabled={busyId === s.id}>
                  {busyId === s.id ? <Loader2 className="animate-spin" /> : "Save"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setCategorizingId(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => startTracking(s)}>
                Track as item
              </Button>
              <Button size="sm" variant="outline" onClick={() => startCategorizing(s)}>
                Just categorize
              </Button>
            </div>
          )}
        </div>
      ))}
      {dismissed.length > 0 && (
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => setShowDismissed((v) => !v)}
            aria-expanded={showDismissed}
            className="flex items-center gap-1 self-start text-caption text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronDown className={`size-3.5 transition-transform ${showDismissed ? "" : "-rotate-90"}`} />
            Dismissed ({dismissed.length})
          </button>
          {showDismissed &&
            dismissed.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2 text-footnote"
              >
                <div className="min-w-0">
                  <div className="truncate text-foreground">{s.displayName}</div>
                  <div className="text-caption text-muted-foreground">
                    {s.amountVaries ? "~" : ""}
                    {formatPrice(s.amountMean, s.currency)} · {s.occurrenceCount}×
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => restore(s.id)} disabled={busyId === s.id}>
                  Restore
                </Button>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

function SuggestionsSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-3 w-44" />
      {[0, 1].map((i) => (
        <Skeleton key={i} className="h-[70px] w-full rounded-lg" />
      ))}
    </div>
  );
}
