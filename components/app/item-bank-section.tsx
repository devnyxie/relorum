"use client";

import { useState } from "react";
import { Repeat, Store, X } from "lucide-react";
import type { Item, ItemRule } from "@/lib/domain";
import { type BankPick, accountScope } from "@/lib/bank-picks";
import { useSeveralAccounts } from "@/lib/use-several-accounts";
import type { ShopSource } from "@/lib/items-api";
import { AddFromBankModal } from "./add-from-bank-modal";

// The item page's "Bank" row: what the item follows (a bill, or every charge
// from a shop), each removable, and one action to add more - something to
// follow, or specific receipts from any shop.
export function ItemBankSection({
  item,
  onFollow,
  onUnfollow,
  onAddCharges,
}: {
  item: Item;
  onFollow: (source: { seriesId: string } | ShopSource) => void;
  onUnfollow: (ruleId: string) => void;
  onAddCharges: (transactionIds: string[]) => void;
}) {
  const [adding, setAdding] = useState(false);
  const severalAccounts = useSeveralAccounts();
  const charges = item.history.filter((e) => e.fromBank).length;

  const pick = (p: BankPick) => {
    if (p.kind === "bill") onFollow({ seriesId: p.bill.seriesId });
    else if (p.kind === "shop") onFollow({ merchantId: p.payee.merchantId!, accountId: p.payee.account?.id });
    else onAddCharges(p.charges.map((c) => c.transactionId));
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {item.rules.map((rule) => (
          <RuleChip key={rule.id} rule={rule} scope={accountScope(rule.account, severalAccounts)} onRemove={() => onUnfollow(rule.id)} />
        ))}
        {item.rules.length === 0 && (
          <span className="text-muted-foreground">{charges ? `${charges} ${charges === 1 ? "charge" : "charges"} added by hand` : "Manual"}</span>
        )}
        <button type="button" onClick={() => setAdding(true)} className="text-callout text-accent transition-colors hover:underline">
          Add from bank
        </button>
      </div>
      <AddFromBankModal item={item} open={adding} onClose={() => setAdding(false)} onPick={pick} />
    </>
  );
}

function RuleChip({ rule, scope, onRemove }: { rule: ItemRule; scope: string | null; onRemove: () => void }) {
  const Icon = rule.kind === "shop" ? Store : Repeat;
  const label = rule.kind === "shop" ? `Everything from ${rule.name}` : rule.name;
  return (
    <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-border px-3 py-1">
      <Icon className="size-3 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 truncate text-caption text-foreground">
        {label}
        {scope && <span className="text-muted-foreground"> · {scope}</span>}
      </span>
      <button
        type="button"
        aria-label={`Stop following ${rule.name}`}
        title="Stop following. Charges already here stay."
        onClick={onRemove}
        className="shrink-0 text-muted-foreground transition-colors hover:text-destructive"
      >
        <X className="size-3" />
      </button>
    </span>
  );
}
