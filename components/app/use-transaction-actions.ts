"use client";

import { useCallback, type Dispatch, type SetStateAction } from "react";
import { toast } from "sonner";
import { setTransactionNote } from "@/lib/accounts-api";
import { reportTransaction, type ExpenseTransaction, type TransactionEdit } from "@/lib/bank-api";
import { relabelTransaction, undoRelabel, type RelabelResult } from "@/lib/labels-api";
import { SAVE_TOAST_ID, saveWithFeedback } from "@/lib/save";
import type { TransactionSubmission } from "./transaction-detail";

function editedFields(edit: TransactionEdit): Partial<ExpenseTransaction> {
  return {
    ...(edit.category && { category: edit.category, category_source: "manual" as const }),
    ...(edit.title && { clean_merchant_name: edit.title, title_source: "manual" as const }),
  };
}

// Restores only the fields this edit touched, so a report flag set in the
// meantime survives the rollback.
function pickEdited(original: ExpenseTransaction, edit: TransactionEdit): Partial<ExpenseTransaction> {
  return {
    ...(edit.category && { category: original.category, category_source: original.category_source }),
    ...(edit.title && { clean_merchant_name: original.clean_merchant_name, title_source: original.title_source }),
  };
}

// Applies a transaction detail submission to the loaded page: the edited
// row at once, the similar payments it reached once saved (refresh). The
// report goes first so its snapshot records what the app showed, not the
// fix being saved alongside it; each half rolls back on its own.
export function useTransactionActions(
  setTransactions: Dispatch<SetStateAction<ExpenseTransaction[]>>,
  refresh: () => Promise<unknown> | void,
  onEdited: () => Promise<void> | void,
) {
  return useCallback(
    async (tx: ExpenseTransaction, { edit, scope, report, note }: TransactionSubmission) => {
      const patchRow = (patch: Partial<ExpenseTransaction>) =>
        setTransactions((prev) => prev.map((t) => (t.id === tx.id ? { ...t, ...patch } : t)));

      if (report) {
        patchRow({ reported: true });
        try {
          await reportTransaction(tx.id, report);
          toast.success("Reported. Thanks!");
        } catch {
          toast.error("Couldn't send the report");
          patchRow({ reported: false });
        }
      }

      if (note !== null) {
        patchRow({ note: note || null });
        if (!(await saveWithFeedback(() => setTransactionNote(tx.id, note), "Couldn't save the note"))) {
          patchRow({ note: tx.note });
        }
      }

      if (!edit) return;
      patchRow(editedFields(edit));
      let result: RelabelResult;
      try {
        result = await relabelTransaction(tx.id, edit, scope);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't save", { id: SAVE_TOAST_ID });
        patchRow(pickEdited(tx, edit));
        return;
      }
      if (scope) await refresh();
      await onEdited();
      const { updated, batch_id } = result;
      if (!batch_id || updated < 2) {
        toast.success("Saved", { id: SAVE_TOAST_ID });
        return;
      }
      toast.success(`Updated ${updated.toLocaleString()} payments`, {
        id: SAVE_TOAST_ID,
        action: {
          label: "Undo",
          onClick: async () => {
            if (await saveWithFeedback(() => undoRelabel(batch_id), "Couldn't undo")) {
              await refresh();
              await onEdited();
            }
          },
        },
      });
    },
    [setTransactions, refresh, onEdited],
  );
}
