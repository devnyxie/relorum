"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { Item } from "@/lib/domain";
import type { BankPick } from "@/lib/bank-picks";
import { getBankPayees, type BankPayee } from "@/lib/items-api";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { PayeeSearch } from "./add-item/bank-payees";

// Gives an existing item something from the bank: a bill or a whole shop to
// follow from now on, or specific receipts (from any shop) to add to its
// history. Picking commits straight away and closes.
//
// Mounted unconditionally so Base UI's Dialog stays mounted across
// opens/closes and its exit transition plays.
export function AddFromBankModal({
  item,
  open,
  onClose,
  onPick,
}: {
  item: Item;
  open: boolean;
  onClose: () => void;
  onPick: (pick: BankPick) => void;
}) {
  const [payees, setPayees] = useState<BankPayee[] | null>(null);

  useEffect(() => {
    if (!open) return;
    setPayees(null);
    let cancelled = false;
    getBankPayees()
      .then((list) => !cancelled && setPayees(list))
      .catch(() => !cancelled && setPayees([]));
    return () => {
      cancelled = true;
    };
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="md" className="bg-surface">
        <DialogHeader>
          <DialogTitle>Add to &ldquo;{item.name}&rdquo; from your bank</DialogTitle>
          <DialogClose>
            <X className="size-4" />
          </DialogClose>
        </DialogHeader>
        <DialogBody>
          {payees === null ? (
            <Skeleton className="h-40 w-full rounded-xl" />
          ) : payees.length === 0 ? (
            <p className="py-3 text-footnote text-muted-foreground">Nothing left at the bank to add.</p>
          ) : (
            <PayeeSearch
              payees={payees}
              selectedKey={null}
              onPick={(pick) => {
                onPick(pick);
                onClose();
              }}
            />
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
