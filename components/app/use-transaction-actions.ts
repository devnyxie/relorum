"use client";

import { useCallback, type Dispatch, type SetStateAction } from "react";
import { toast } from "sonner";
import { reportTransaction, updateTransaction, type ExpenseTransaction, type TransactionEdit } from "@/lib/bank-api";
import { saveWithFeedback } from "@/lib/save";
import type { TransactionSubmission } from "./transaction-detail";

function editedFields(edit: TransactionEdit): Partial<ExpenseTransaction> {
  return {
    ...(edit.category && { category: edit.category, category_manual: true }),
    ...(edit.title && { clean_merchant_name: edit.title, clean_merchant_name_manual: true }),
  };
}

// Applies a transaction detail submission optimistically to the loaded page.
// The report goes first so its snapshot records what the app showed, not
// the fix being saved alongside it; each half rolls back on its own.
export function useTransactionActions(
  transactions: ExpenseTransaction[],
  setTransactions: Dispatch<SetStateAction<ExpenseTransaction[]>>,
  onEdited: () => void,
) {
  return useCallback(
    async (tx: ExpenseTransaction, { edit, applyToSeries, report }: TransactionSubmission) => {
      const affected = (t: ExpenseTransaction) =>
        t.id === tx.id || (applyToSeries && !!tx.series_id && t.series_id === tx.series_id);

      if (report) {
        setTransactions((prev) => prev.map((t) => (t.id === tx.id ? { ...t, reported: true } : t)));
        try {
          await reportTransaction(tx.id, report);
          toast.success("Reported. Thanks!");
        } catch {
          toast.error("Couldn't send the report");
          setTransactions((prev) => prev.map((t) => (t.id === tx.id ? { ...t, reported: false } : t)));
        }
      }

      if (!edit) return;
      const before = new Map(transactions.filter(affected).map((t) => [t.id, t]));
      setTransactions((prev) => prev.map((t) => (before.has(t.id) ? { ...t, ...editedFields(edit) } : t)));
      const saved = await saveWithFeedback(async () => {
        await updateTransaction(tx.id, edit, applyToSeries);
        onEdited();
      });
      if (!saved) {
        setTransactions((prev) =>
          prev.map((t) => {
            const original = before.get(t.id);
            return original ? { ...t, ...pickEdited(original, edit) } : t;
          }),
        );
      }
    },
    [transactions, setTransactions, onEdited],
  );
}

// Restores only the fields this edit touched, so a report flag set in the
// meantime survives the rollback.
function pickEdited(original: ExpenseTransaction, edit: TransactionEdit): Partial<ExpenseTransaction> {
  return {
    ...(edit.category && { category: original.category, category_manual: original.category_manual }),
    ...(edit.title && {
      clean_merchant_name: original.clean_merchant_name,
      clean_merchant_name_manual: original.clean_merchant_name_manual,
    }),
  };
}
