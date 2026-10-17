"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  categorizePaymentSeries,
  dismissPaymentSeries,
  dismissPaymentSeriesBatch,
  getPaymentSeries,
  restorePaymentSeries,
  type PaymentSeries,
} from "./bank-api";
import { useAppState } from "./app-state";

// The "we noticed a recurring payment" feed (docs/ideas/pattern-recognizer.md)
// and its resolutions - shared by every view of it. "Track" opens the global
// AddItemModal (openAddItemFor), never a second modal; "categorize" rewrites
// the series' Expenses category/name retroactively.
export function usePaymentSeriesSuggestions(refreshSignal: number) {
  const [suggestions, setSuggestions] = useState<PaymentSeries[]>([]);
  const [dismissed, setDismissed] = useState<PaymentSeries[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { openAddItemFor, addOpen } = useAppState();
  // Whether the global modal was opened from this feed, so it refetches
  // (dropping a tracked series) once that modal closes.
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

  // Refetches after each sync too - a series promoted by it shows up then.
  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  useEffect(() => {
    if (wasOpen.current && !addOpen && trackingFromHere.current) {
      trackingFromHere.current = false;
      load();
    }
    wasOpen.current = addOpen;
  }, [addOpen, load]);

  async function dismiss(id: string) {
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

  async function dismissAll() {
    const shown = suggestions;
    setSuggestions([]);
    setDismissed((prev) => [...shown.map((s) => ({ ...s, status: "dismissed" })), ...prev]);
    try {
      await dismissPaymentSeriesBatch(shown.map((s) => s.id));
    } catch {
      toast.error("Couldn't dismiss suggestions");
      load();
    }
  }

  async function restore(id: string) {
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

  // Resolves whether it was saved, so the caller can close its form.
  async function categorize(id: string, input: { category: string; cleanName?: string }): Promise<boolean> {
    if (!input.category) {
      toast.error("Pick a category");
      return false;
    }
    setBusyId(id);
    try {
      await categorizePaymentSeries(id, input);
      setSuggestions((prev) => prev.filter((s) => s.id !== id));
      toast.success("Applied to every matching transaction");
      return true;
    } catch {
      toast.error("Couldn't save category");
      return false;
    } finally {
      setBusyId(null);
    }
  }

  function track(id: string) {
    trackingFromHere.current = true;
    openAddItemFor(id);
  }

  return { loading, suggestions, dismissed, busyId, dismiss, dismissAll, restore, categorize, track };
}
