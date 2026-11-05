"use client";

import { useCallback, useEffect, useState } from "react";
import { useAppState } from "./app-state";
import {
  createIncomeSource,
  deleteIncomeSource,
  getIncomeSources,
  getIncomeSuggestions,
  updateIncomeSource,
  type IncomeSource,
  type IncomeSourceInput,
  type IncomeSuggestion,
} from "./income-api";

// The user's income and, while there's none, what looks like it. Every
// change refreshes money, since Flexible projects from it. Mutations throw;
// callers report them through saveWithFeedback.
export function useIncome() {
  const { refreshMoney } = useAppState();
  const [sources, setSources] = useState<IncomeSource[] | null>(null);
  const [suggestions, setSuggestions] = useState<IncomeSuggestion[]>([]);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, suggested] = await Promise.all([getIncomeSources(), getIncomeSuggestions()]);
      setSources(list);
      setSuggestions(suggested);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const add = useCallback(
    async (source: IncomeSourceInput) => {
      const saved = await createIncomeSource(source);
      setSources((prev) => [...(prev ?? []), saved]);
      // A confirmed suggestion's payments are taken; the rest may still apply.
      setSuggestions((prev) => prev.filter((s) => !s.series_ids.some((id) => saved.series_ids.includes(id))));
      await refreshMoney();
      return saved;
    },
    [refreshMoney],
  );

  const update = useCallback(
    async (source: IncomeSource) => {
      const saved = await updateIncomeSource(source);
      setSources((prev) => (prev ?? []).map((s) => (s.id === saved.id ? saved : s)));
      await refreshMoney();
    },
    [refreshMoney],
  );

  const remove = useCallback(
    async (id: string) => {
      await deleteIncomeSource(id);
      setSources((prev) => (prev ?? []).filter((s) => s.id !== id));
      await Promise.all([refreshMoney(), getIncomeSuggestions().then(setSuggestions)]);
    },
    [refreshMoney],
  );

  return { sources, suggestions, failed, retry: load, add, update, remove };
}
