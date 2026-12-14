"use client";

import { Repeat, Store, X } from "lucide-react";
import type { Item, ItemRule } from "@/lib/domain";
import { accountScope } from "@/lib/bank-picks";
import { useSeveralAccounts } from "@/lib/use-several-accounts";
import { useAppState } from "@/lib/app-state";

// What the item follows at the bank - a bill, or every charge from a shop -
// each removable, and one action to add more (the picker lives with the page,
// which also opens it from its Link action).
export function ItemBankSection({
  item,
  onAdd,
  onUnfollow,
}: {
  item: Item;
  onAdd: () => void;
  onUnfollow: (ruleId: string) => void;
}) {
  const severalAccounts = useSeveralAccounts();
  const { bankState } = useAppState();
  const charges = item.history.filter((e) => e.fromBank).length;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {item.rules.map((rule) => (
        <RuleChip key={rule.id} rule={rule} scope={accountScope(rule.account, severalAccounts)} onRemove={() => onUnfollow(rule.id)} />
      ))}
      {item.rules.length === 0 && (
        <span>{charges ? `${charges} ${charges === 1 ? "charge" : "charges"} added by hand` : "Manual"}</span>
      )}
      {bankState !== "none" && (
        <button type="button" onClick={onAdd} className="text-footnote font-medium text-accent transition-colors hover:underline">
          {item.rules.length ? "Add more" : "Link a bank payment"}
        </button>
      )}
    </div>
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
