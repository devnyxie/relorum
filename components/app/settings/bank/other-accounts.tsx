"use client";

import { useState } from "react";
import { Loader2, Plus, Trash2, Wallet } from "lucide-react";
import { useAppState } from "@/lib/app-state";
import type { Account } from "@/lib/accounts-api";
import { useAuth } from "@/lib/auth-context";
import { formatPrice } from "@/lib/domain";
import { numericInput } from "@/lib/numeric-input";
import { saveWithFeedback } from "@/lib/save";
import { useConfirm } from "@/lib/use-confirm";
import { useCurrencyOptions } from "@/lib/use-currency-options";
import { ActionMenu } from "@/components/app/action-menu";
import { AutosaveText } from "@/components/app/autosave-field";
import { MoneyAddon } from "@/components/app/money-addon";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { SettingsSection } from "../settings-list";

function parseAmount(raw: string): string | null {
  const amount = Number(raw.trim());
  return raw.trim() === "" || !Number.isFinite(amount) || amount < 0 ? null : String(amount);
}

// Cash or a bank Relorum can't reach: the user states what's there, and it
// counts toward totals and can hold money set aside for wishes like a bank account.
export function OtherAccountsSection({
  title = "Other accounts",
  description = "Cash, or a bank Relorum can't connect to. Update the balance when it changes.",
}: {
  title?: string;
  description?: string;
}) {
  const { accounts } = useAppState();
  const manual = accounts.filter((a) => a.kind === "manual");
  const [adding, setAdding] = useState(false);

  return (
    <SettingsSection
      id="other-accounts"
      title={title}
      description={description}
    >
      {manual.map((account) => (
        <ManualAccountRow key={account.id} account={account} />
      ))}
      {adding ? (
        <AddAccountForm onDone={() => setAdding(false)} />
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="flex items-center gap-2 self-start text-footnote font-medium text-accent outline-none transition-opacity hover:opacity-80 focus-visible:underline"
        >
          <Plus className="size-4" aria-hidden />
          Add account
        </button>
      )}
    </SettingsSection>
  );
}

function ManualAccountRow({ account }: { account: Account }) {
  const { renameAccount, setAccountBalance, deleteAccount } = useAppState();
  const { confirm, dialog } = useConfirm();

  async function remove() {
    const ok = await confirm({
      title: `Delete ${account.name}?`,
      description: "Its balance stops counting toward your totals.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (ok) await saveWithFeedback(() => deleteAccount(account.id), "Couldn't delete account");
  }

  return (
    <div className="flex items-center gap-3">
      {dialog}
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <Wallet className="size-4.5" aria-hidden />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <AutosaveText
          appearance="plain"
          value={account.name}
          parse={(raw) => (raw.trim() === "" ? null : raw.trim().slice(0, 40))}
          onSave={(next) => renameAccount(account.id, next)}
          ariaLabel={`Rename ${account.name}`}
          className="-ml-2 truncate text-footnote font-medium text-foreground"
        />
        <span className="text-caption text-faint">{account.currency}</span>
      </div>
      <AutosaveText
        value={account.balance ?? "0"}
        format={(v) => formatPrice(Number(v), account.currency)}
        numeric="decimal"
        parse={parseAmount}
        onSave={(next) => setAccountBalance(account.id, Number(next))}
        ariaLabel={`${account.name} balance`}
        className="shrink-0 text-footnote tabular-nums"
      />
      <ActionMenu
        title={account.name}
        actions={[{ label: "Delete", icon: Trash2, onSelect: remove, destructive: true }]}
      />
    </div>
  );
}

function AddAccountForm({ onDone }: { onDone: () => void }) {
  const { createAccount } = useAppState();
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState(user?.primary_currency ?? "");
  const [balance, setBalance] = useState("");
  const [saving, setSaving] = useState(false);
  const currencyOptions = useCurrencyOptions(currency);
  const amount = parseAmount(balance);
  const valid = name.trim() !== "" && currency !== "" && amount !== null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setSaving(true);
    const ok = await saveWithFeedback(
      () => createAccount({ name: name.trim(), currency, balance: Number(amount) }),
      "Couldn't add account",
    );
    setSaving(false);
    if (ok) onDone();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-account-name" className="text-footnote text-muted-foreground">
            Name
          </Label>
          <Input
            id="new-account-name"
            value={name}
            maxLength={40}
            placeholder="Cash"
            autoFocus
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-account-currency" className="text-footnote text-muted-foreground">
            Currency
          </Label>
          <Select searchable
            id="new-account-currency"
            options={currencyOptions}
            value={currency}
            onChange={setCurrency}
            searchPlaceholder="Search currencies"
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="new-account-balance" className="text-footnote text-muted-foreground">
          Balance now
        </Label>
        <InputGroup>
          <MoneyAddon currency={currency} />
          <InputGroupInput
            id="new-account-balance"
            value={balance}
            placeholder="0"
            {...numericInput("decimal", setBalance)}
          />
        </InputGroup>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!valid || saving}>
          {saving && <Loader2 className="animate-spin" />}
          Add account
        </Button>
      </div>
    </form>
  );
}
