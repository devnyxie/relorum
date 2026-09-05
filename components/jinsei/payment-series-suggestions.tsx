"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import {
  categorizePaymentSeries,
  dismissPaymentSeries,
  getPaymentSeries,
  type PaymentSeries,
} from "@/lib/bank-api";
import { trackPaymentSeries } from "@/lib/items-api";
import { EDITABLE_CATEGORIES } from "@/components/jinsei/expenses-app";
import { formatPrice, shortDate, type ItemType } from "@/lib/jinsei";
import { useAppState } from "@/lib/app-state";
import { AddItemModal } from "./add-item-modal";

// Phases 2+3 of docs/ideas/pattern-recognizer.md: the proactive "we
// noticed a recurring payment" feed, with both resolution actions -
// "Track as item" (creates a tracked_items row pre-linked to the series,
// see POST /payment-series/:id/track - collected via the same AddItemModal
// the plain "Add item" flow uses, not a second hand-rolled form, see
// docs/ideas/items-rework-plan.md's Phase 3) and "Just categorize" (rewrites
// the Expense-page category/name retroactively, no item created).
export function PaymentSeriesSuggestions({ refreshSignal }: { refreshSignal: number }) {
  const [suggestions, setSuggestions] = useState<PaymentSeries[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [categorizingId, setCategorizingId] = useState<string | null>(null);
  const [category, setCategory] = useState("");
  const [cleanName, setCleanName] = useState("");

  const [trackingId, setTrackingId] = useState<string | null>(null);
  // The just-created item still needs to land in the global items list (see
  // useAppState's receiveItem) so Home/Items reflect it immediately, not
  // just the next time /items happens to refetch.
  const { receiveItem } = useAppState();

  const load = useCallback(() => {
    setLoading(true);
    getPaymentSeries("suggested")
      .then(setSuggestions)
      .catch(() => setSuggestions([]))
      .finally(() => setLoading(false));
  }, []);

  // Refetches both on mount and whenever the parent bumps refreshSignal
  // (right after a sync reports new transactions) - a card promoted
  // during that sync should show up without a manual page reload.
  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  function closeForms() {
    setCategorizingId(null);
    setTrackingId(null);
  }

  async function handleDismiss(id: string) {
    setBusyId(id);
    try {
      await dismissPaymentSeries(id);
      setSuggestions((prev) => prev.filter((s) => s.id !== id));
    } catch {
      toast.error("Couldn't dismiss suggestion");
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
    setTrackingId(s.id);
  }

  async function handleSaveTrack(input: { itemName: string; itemType: ItemType; category: string }) {
    const id = trackingId;
    if (!id) return;
    setBusyId(id);
    try {
      const created = await trackPaymentSeries(id, input);
      receiveItem(created);
      setSuggestions((prev) => prev.filter((s) => s.id !== id));
      setTrackingId(null);
      toast.success(`Tracking "${input.itemName}"`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't track this item");
    } finally {
      setBusyId(null);
    }
  }

  if (loading || suggestions.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-[11px] font-medium uppercase tracking-widest text-faint">
        Recurring payments we noticed
      </h3>
      {suggestions.map((s) => (
        <div
          key={s.id}
          className="flex flex-col gap-2 rounded-lg border border-border p-3 text-[13px]"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-medium text-foreground">{s.displayName}</div>
              <div className="mt-0.5 text-[12px] text-muted-foreground">
                {s.amountVaries ? "~" : ""}
                {formatPrice(s.amountMean, s.currency)} · {s.occurrenceCount}×{" "}
                {shortDate(s.firstSeen)} – {shortDate(s.lastSeen)}
              </div>
            </div>
            <button
              type="button"
              aria-label="Not now"
              onClick={() => handleDismiss(s.id)}
              disabled={busyId === s.id}
              className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </div>

          {categorizingId === s.id ? (
            <div className="flex flex-col gap-2 border-t border-border pt-2">
              <input
                value={cleanName}
                onChange={(e) => setCleanName(e.target.value)}
                placeholder="Name (e.g. Rent)"
                className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-[12px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-[12px] text-foreground focus:border-accent focus:outline-none"
              >
                <option value="" className="bg-popover">
                  Choose a category…
                </option>
                {EDITABLE_CATEGORIES.map((c) => (
                  <option key={c} value={c} className="bg-popover">
                    {c}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveCategory(s.id)}
                  disabled={busyId === s.id}
                  className="rounded-md bg-accent px-3 py-1.5 text-[12px] font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                  {busyId === s.id ? <Loader2 className="size-3.5 animate-spin" /> : "Save"}
                </button>
                <button
                  type="button"
                  onClick={() => setCategorizingId(null)}
                  className="text-[12px] text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => startTracking(s)}
                className="rounded-md border border-dashed border-border px-2.5 py-1 text-[12px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
              >
                Track as item
              </button>
              <button
                type="button"
                onClick={() => startCategorizing(s)}
                className="rounded-md border border-dashed border-border px-2.5 py-1 text-[12px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
              >
                Just categorize
              </button>
            </div>
          )}
        </div>
      ))}

      {trackingId &&
        (() => {
          const s = suggestions.find((x) => x.id === trackingId);
          if (!s) return null;
          return (
            <AddItemModal
              trackSeries={{ displayName: s.displayName }}
              onClose={() => setTrackingId(null)}
              onTrack={handleSaveTrack}
            />
          );
        })()}
    </div>
  );
}
