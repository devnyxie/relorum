"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import type { Item } from "@/lib/domain";
import { useAppState } from "@/lib/app-state";
import { type BankPayee, type RuleSource } from "@/lib/items-api";
import { wholePayee } from "@/lib/bank-picks";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { PayeeBrowser } from "./payee-browser";
import { PayeePanel, type LinkChoice } from "./payee-panel";

// Links an existing item to the bank: a repeating payment or a whole shop to
// follow from now on, or past charges picked one by one. Payees on the left
// (the item's likely ones first), the chosen one on the right; on a phone
// the two are steps.
//
// Mounted unconditionally so the Dialog's exit transition plays.
export function LinkBankDialog({
  item,
  open,
  onClose,
  onFollow,
  onUnfollow,
  onAddCharges,
}: {
  item: Item;
  open: boolean;
  onClose: () => void;
  onFollow: (source: RuleSource) => Promise<boolean>;
  onUnfollow: (ruleId: string) => void;
  onAddCharges: (transactionIds: string[]) => Promise<boolean>;
}) {
  const isDesktop = useIsDesktop();
  const { bankPayees: payees, refreshBankPayees } = useAppState();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const selected = payees?.find((p) => p.key === selectedKey) ?? null;

  // In hand already; this catches up, and again once a follow changes who holds what.
  useEffect(() => {
    if (open) refreshBankPayees();
  }, [open, item.rules.length, refreshBankPayees]);

  const close = () => {
    onClose();
    setSelectedKey(null);
  };

  const send = (payee: BankPayee, choice: LinkChoice): Promise<boolean> => {
    if (choice.kind === "charges") return onAddCharges(choice.transactionIds);
    if (choice.kind === "bill") return onFollow({ seriesId: choice.bill.seriesId });
    if (choice.kind === "shop") return onFollow(wholePayee(payee));
    const amounts = { amountMin: choice.min, amountMax: choice.max };
    return onFollow(payee.merchantId ? { merchantId: payee.merchantId, accountId: payee.account?.id, ...amounts } : { seriesId: payee.seriesId!, ...amounts });
  };

  const link = async (payee: BankPayee, choice: LinkChoice) => {
    setLinking(true);
    const linked = await send(payee, choice);
    setLinking(false);
    // Refused because the list was out of date: show what's true now.
    if (!linked) return refreshBankPayees();
    toast.success(
      choice.kind === "charges"
        ? `Linked ${choice.transactionIds.length === 1 ? "a charge" : `${choice.transactionIds.length} charges`} to ${item.name}`
        : `${item.name} now follows ${payee.name}`,
    );
    close();
  };

  const browser = (
    <PayeeBrowser
      item={item}
      payees={payees}
      selectedKey={selectedKey}
      autoFocus={isDesktop === true}
      onSelect={(p) => setSelectedKey(p.key)}
      onUnfollow={onUnfollow}
    />
  );
  const panel = selected && (
    <PayeePanel
      key={selected.key}
      item={item}
      payee={selected}
      onBack={isDesktop ? undefined : () => setSelectedKey(null)}
      onLink={(choice) => link(selected, choice)}
      linking={linking}
    />
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="flex h-[min(44rem,88dvh)] max-w-4xl flex-col gap-0 overflow-hidden p-0 max-md:h-[88dvh]">
        <div className="flex items-start justify-between gap-4 pb-3 md:border-b md:border-border md:px-6 md:py-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            <DialogTitle>Link a bank payment</DialogTitle>
            <p className="truncate text-footnote text-muted-foreground">Its charges show up in {item.name}.</p>
          </div>
          <DialogClose>
            <X className="size-4" />
          </DialogClose>
        </div>
        {isDesktop ? (
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,21rem)_minmax(0,1fr)]">
            <div className="flex min-h-0 flex-col border-r border-border">{browser}</div>
            <div className="flex min-h-0 flex-col">{panel ?? <NothingPicked />}</div>
          </div>
        ) : (
          <div className="-mx-5 -mb-5 flex min-h-0 flex-1 flex-col">{panel ?? browser}</div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function NothingPicked() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1 px-10 text-center">
      <p className="text-subhead text-foreground">Pick a payment</p>
      <p className="text-footnote text-muted-foreground">See its charges and choose what links: one repeating payment, a whole shop, or single charges.</p>
    </div>
  );
}
