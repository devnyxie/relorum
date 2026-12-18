"use client";

import { useCallback, useEffect, useState } from "react";
import { useAppState } from "./app-state";
import {
  createIncomeSource,
  deleteIncomeSource,
  dismissIncomeSuggestion,
  getIncomePaymentChoices,
  getIncomeSources,
  getIncomeSuggestions,
  updateIncomeSource,
  type IncomePayment,
  type IncomeSource,
  type IncomeSourceInput,
  type IncomeSuggestion,
  type ListedIncome,
} from "./income-api";

// The user's income, what looks like more of it, and the recurring
// payments it can come from. Every change reloads all three (links move
// payments between them) and refreshes money, since Flexible projects from
// it. Mutations throw; callers report them through saveWithFeedback.
export function useIncome() {
  const { refreshMoney } = useAppState();
  const [sources, setSources] = useState<ListedIncome[] | null>(null);
  const [suggestions, setSuggestions] = useState<IncomeSuggestion[]>([]);
  const [payments, setPayments] = useState<IncomePayment[]>([]);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, suggested, choices] = await Promise.all([
        getIncomeSources(),
        getIncomeSuggestions(),
        getIncomePaymentChoices(),
      ]);
      setSources(list);
      setSuggestions(suggested);
      setPayments(choices);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const changed = useCallback(() => Promise.all([load(), refreshMoney()]), [load, refreshMoney]);

  const add = useCallback(
    async (source: IncomeSourceInput) => {
      const saved = await createIncomeSource(source);
      await changed();
      return saved;
    },
    [changed],
  );

  const update = useCallback(
    async (source: IncomeSource) => {
      await updateIncomeSource(source);
      await changed();
    },
    [changed],
  );

  const remove = useCallback(
    async (id: string) => {
      await deleteIncomeSource(id);
      await changed();
    },
    [changed],
  );

  const dismiss = useCallback(
    async (suggestion: IncomeSuggestion) => {
      setSuggestions((prev) => prev.filter((s) => s !== suggestion));
      await dismissIncomeSuggestion(suggestion.series_ids);
    },
    [],
  );

  return { sources, suggestions, payments, failed, retry: load, add, update, remove, dismiss };
}
