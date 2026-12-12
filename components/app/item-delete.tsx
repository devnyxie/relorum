"use client";

import { type Item, formatPrice, shortDate, stillCharged } from "@/lib/domain";
import { useConfirm } from "@/lib/use-confirm";

// Delete, confirmed - and warned when the bank is still charging for it,
// since deleting here doesn't stop the payments. Render `dialog` once.
export function useDeleteItem(item: Item, onDelete: () => void) {
  const { confirm, dialog } = useConfirm();

  async function requestDelete() {
    const charge = stillCharged(item);
    const confirmed = await confirm({
      title: `Delete "${item.name}"?`,
      description: charge
        ? `It's still being charged - last ${formatPrice(charge.price, charge.currency)} on ${shortDate(charge.date)}. Deleting it here won't stop the payments.`
        : "This can't be undone.",
      confirmLabel: charge ? "Delete anyway" : "Delete",
      destructive: true,
    });
    if (confirmed) onDelete();
  }

  return { requestDelete, dialog };
}
