"use client";

import { useState } from "react";
import { ListChecks, Repeat, Store, X } from "lucide-react";
import type { RuleEdit } from "@/lib/items-api";
import { RuleAmountsDialog } from "./rule-amounts-dialog";
import type { Item, ItemRule } from "@/lib/domain";
import { accountScope } from "@/lib/bank-picks";
import { ruleDetail, ruleLabel, takesEverything } from "@/lib/payee-text";
import { useSeveralAccounts } from "@/lib/use-several-accounts";
import { useAppState } from "@/lib/app-state";

// What the item follows at the bank - a payee, at its usual amount or any -
// each removable, and one action to add more (the picker lives with the page,
// which also opens it from its Link action).
export function ItemBankSection({
  item,
  onAdd,
  onUnfollow,
  onUpdateRule,
}: {
  item: Item;
  onAdd: () => void;
  onUnfollow: (ruleId: string) => void;
  onUpdateRule: (ruleId: string, edit: RuleEdit) => Promise<void>;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const editingRule = item.rules.find((r) => r.id === editing);
  const severalAccounts = useSeveralAccounts();
  const { bankState } = useAppState();
  const charges = item.history.filter((e) => e.fromBank).length;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {item.rules.map((rule) => (
        <RuleChip
          key={rule.id}
          rule={rule}
          scope={accountScope(rule.account, severalAccounts)}
          onEdit={() => setEditing(rule.id)}
          onRemove={() => onUnfollow(rule.id)}
        />
      ))}
      {item.rules.length === 0 && (
        <span>{charges ? `${charges} ${charges === 1 ? "charge" : "charges"} added by hand` : "Manual"}</span>
      )}
      {bankState !== "none" && (
        <button type="button" onClick={onAdd} className="text-footnote font-medium text-accent transition-colors hover:underline">
          {item.rules.length ? "Add more" : "Link a bank payment"}
        </button>
      )}
      {editingRule && (
        <RuleAmountsDialog
          rule={editingRule}
          itemName={item.name}
          open
          onClose={() => setEditing(null)}
          onSave={(edit) => onUpdateRule(editingRule.id, edit)}
        />
      )}
    </div>
  );
}

function RuleChip({ rule, scope, onEdit, onRemove }: { rule: ItemRule; scope: string | null; onEdit: () => void; onRemove: () => void }) {
  const Icon = takesEverything(rule) ? Store : rule.checkEach && !rule.settled ? ListChecks : Repeat;
  const label = ruleLabel(rule);
  return (
    <span title={ruleDetail(rule)} className="inline-flex max-w-full items-center gap-2 rounded-full border border-border px-3 py-1">
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Choose which payments from ${rule.payee} count`}
        className="flex min-w-0 items-center gap-2 text-left transition-colors hover:text-accent"
      >
        <Icon className="size-3 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 truncate text-caption">
          {label}
          {scope && <span className="text-muted-foreground"> · {scope}</span>}
        </span>
      </button>
      <button
        type="button"
        aria-label={`Stop following ${label}`}
        title="Stop following. Charges already here stay."
        onClick={onRemove}
        className="shrink-0 text-muted-foreground transition-colors hover:text-destructive"
      >
        <X className="size-3" />
      </button>
    </span>
  );
}
