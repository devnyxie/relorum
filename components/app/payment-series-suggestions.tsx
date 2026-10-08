"use client";

import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import {
  categorizePaymentSeries,
  dismissPaymentSeries,
  getPaymentSeries,
  restorePaymentSeries,
  type PaymentSeries,
} from "@/lib/bank-api";
import { EDITABLE_CATEGORIES } from "@/lib/expense-categories";
import { formatPrice, shortDate } from "@/lib/domain";
import { useAppState } from "@/lib/app-state";
import { Skeleton } from "@/components/ui/skeleton";

// Phases 2+3 of docs/ideas/pattern-recognizer.md: the proactive "we
// noticed a recurring payment" feed, with both resolution actions -
// "Track as item" (creates a tracked_items row pre-linked to the series,
// see POST /payment-series/:id/track, via the same global AddItemModal
// every "Add" button opens - see openAddItemFor in lib/use-items.ts, not a
// second modal instance mounted here) and "Just categorize" (rewrites the
// Expense-page category/name retroactively, no item created).
export function PaymentSeriesSuggestions({ refreshSignal }: { refreshSignal: number }) {
  const [suggestions, setSuggestions] = useState<PaymentSeries[]>([]);
  const [dismissed, setDismissed] = useState<PaymentSeries[]>([]);
  const [showDismissed, setShowDismissed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [categorizingId, setCategorizingId] = useState<string | null>(null);
  const [category, setCategory] = useState("");
  const [cleanName, setCleanName] = useState("");

  const { openAddItemFor, addOpen } = useAppState();
  // Tracks whether the global modal was opened *from this component* (as
  // opposed to a plain "Add" button elsewhere) so the feed knows to refetch
  // and drop the just-tracked card once that modal closes, without needing
  // its own copy of trackPaymentSeries's success handling - the modal
  // itself (via lib/use-items.ts's trackSeries) already updates the global
  // items list.
  const trackingFromHere = useRef(false);
  const wasOpen = useRef(false);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([getPaymentSeries("suggested"), getPaymentSeries("dismissed")])
      .then(([suggested, hidden]) => {
        setSuggestions(suggested);
        setDismissed(hidden);
      })
      .catch(() => {
        setSuggestions([]);
        setDismissed([]);
      })
      .finally(() => setLoading(false));
  }, []);

  // Refetches both on mount and whenever the parent bumps refreshSignal
  // (right after a sync reports new transactions) - a card promoted
  // during that sync should show up without a manual page reload.
  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  // The modal closing after a track started from this component's own
  // "Track as item" button is the signal to refetch - covers both a
  // successful track (the card should disappear) and a cancel (harmless
  // extra refetch).
  useEffect(() => {
    if (wasOpen.current && !addOpen && trackingFromHere.current) {
      trackingFromHere.current = false;
      load();
    }
    wasOpen.current = addOpen;
  }, [addOpen, load]);

  function closeForms() {
    setCategorizingId(null);
  }

  async function handleDismiss(id: string) {
    setBusyId(id);
    try {
      await dismissPaymentSeries(id);
      const hidden = suggestions.find((s) => s.id === id);
      setSuggestions((prev) => prev.filter((s) => s.id !== id));
      if (hidden) setDismissed((prev) => [{ ...hidden, status: "dismissed" }, ...prev]);
    } catch {
      toast.error("Couldn't dismiss suggestion");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestore(id: string) {
    setBusyId(id);
    try {
      await restorePaymentSeries(id);
      load();
    } catch {
      toast.error("Couldn't restore suggestion");
    } finally {
      setBusyId(null);
    }
  }

  function startCategorizing(s: PaymentSeries) {
    closeForms();
    setCategorizingId(s.id);
    setCategory(EDITABLE_CATEGORIES.includes(s.category as (typeof EDITABLE_CATEGORIES)[number]) ? s.category : "");
    setCleanName(s.displayName);
  }

  async function handleSaveCategory(id: string) {
    if (!category) {
      toast.error("Pick a category");
      return;
    }
    setBusyId(id);
    try {
      await categorizePaymentSeries(id, { category, cleanName: cleanName.trim() || undefined });
      setSuggestions((prev) => prev.filter((s) => s.id !== id));
      setCategorizingId(null);
      toast.success("Applied to every matching transaction");
    } catch {
      toast.error("Couldn't save category");
    } finally {
      setBusyId(null);
    }
  }

  function startTracking(s: PaymentSeries) {
    closeForms();
    trackingFromHere.current = true;
    openAddItemFor(s.id);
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
              onClick={() => handleDismiss(s.id)}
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
                <Button size="sm" variant="outline" onClick={() => handleRestore(s.id)} disabled={busyId === s.id}>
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
