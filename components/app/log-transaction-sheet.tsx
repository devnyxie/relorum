"use client";

import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import type { Account, LoggedTransactionInput } from "@/lib/accounts-api";
import { useAppState } from "@/lib/app-state";
import type { ExpenseTransaction } from "@/lib/bank-api";
import { EDITABLE_CATEGORIES } from "@/lib/expense-categories";
import { saveWithFeedback } from "@/lib/save";
import { useConfirm } from "@/lib/use-confirm";
import { DateField } from "./date-field";
import { DetailSheet } from "./detail-sheet";
import { SheetToolbar, useScrolled } from "./sheet-toolbar";
import { SettingsRow, SettingsSection } from "./settings/settings-list";

const todayISO = () => new Date().toLocaleDateString("en-CA");

// What the sheet opens on: a new transaction on an account, or one already
// logged.
export type LogTarget = { kind: "new"; accountId: string } | { kind: "edit"; id: string; input: LoggedTransactionInput };

const NO_CATEGORY = "none";

// The sheet's target for a transaction logged by hand.
export function editTarget(tx: ExpenseTransaction): LogTarget {
  return {
    kind: "edit",
    id: tx.id,
    input: {
      account_id: tx.account_id,
      direction: tx.credit_debit === "CRDT" ? "in" : "out",
      amount: parseFloat(tx.amount),
      date: tx.booking_date ?? "",
      title: tx.clean_merchant_name ?? tx.counterparty_name,
      category: tx.category,
    },
  };
}

export function LogTransactionSheet({ target, onClose }: { target: LogTarget | null; onClose: () => void }) {
  // Kept through the exit animation.
  const [shown, setShown] = useState(target);
  if (target && target !== shown) setShown(target);

  return (
    <DetailSheet open={target !== null} onOpenChange={(open) => !open && onClose()} title="Transaction">
      {shown && <LogTransactionBody key={shown.kind === "edit" ? shown.id : `new-${shown.accountId}`} target={shown} onClose={onClose} />}
    </DetailSheet>
  );
}

function LogTransactionBody({ target, onClose }: { target: LogTarget; onClose: () => void }) {
  const { accounts, logTransaction, editLoggedTransaction, deleteLoggedTransaction } = useAppState();
  const manual = accounts.filter((a) => a.kind === "manual");
  const initial: LoggedTransactionInput =
    target.kind === "edit"
      ? target.input
      : { account_id: target.accountId, direction: "out", amount: 0, date: todayISO(), title: "", category: null };
  const [draft, setDraft] = useState(initial);
  const [amount, setAmount] = useState(target.kind === "edit" ? String(target.input.amount) : "");
  const [busy, setBusy] = useState(false);
  const { scrolled, onScroll } = useScrolled();
  const { confirm, dialog } = useConfirm();

  const account: Account | undefined = manual.find((a) => a.id === draft.account_id);
  const parsed = Number(amount.replace(",", "."));
  const valid = amount.trim() !== "" && Number.isFinite(parsed) && parsed > 0 && draft.title.trim() !== "" && !!draft.date;

  async function save() {
    if (!valid) return;
    setBusy(true);
    const input = { ...draft, amount: parsed, title: draft.title.trim() };
    const ok = await saveWithFeedback(
      () => (target.kind === "edit" ? editLoggedTransaction(target.id, input) : logTransaction(input)),
      target.kind === "edit" ? "Couldn't save it" : "Couldn't add it",
    );
    setBusy(false);
    if (ok) onClose();
  }

  async function remove() {
    if (target.kind !== "edit") return;
    const ok = await confirm({
      title: `Delete ${target.input.title}?`,
      description: "Its amount comes off the account's balance history.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (ok && (await saveWithFeedback(() => deleteLoggedTransaction(target.id), "Couldn't delete it"))) onClose();
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto" onScroll={onScroll}>
      {dialog}
      <SheetToolbar
        scrolled={scrolled}
        onClose={onClose}
        leading={
          <span className="pl-2 text-footnote text-muted-foreground">
            {target.kind === "edit" ? "Transaction" : "New transaction"}
          </span>
        }
        menu={
          target.kind === "edit" && (
            <DropdownMenuItem variant="destructive" onClick={remove}>
              <Trash2 />
              Delete transaction
            </DropdownMenuItem>
          )
        }
      />
      <form
        className="mx-auto flex w-full max-w-xl flex-col gap-7 px-5 pb-8 pt-2 md:px-8"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <SegmentedControl
          ariaLabel="Money out or in"
          value={draft.direction}
          options={[
            { value: "out", label: "Spent" },
            { value: "in", label: "Received" },
          ]}
          onChange={(direction) => setDraft({ ...draft, direction })}
        />
        <SettingsSection>
          <SettingsRow label="Amount">
            <div className="flex items-center gap-2 @sm:w-56">
              <Input
                aria-label="Amount"
                autoFocus={target.kind === "new"}
                inputMode="decimal"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))}
                className="tabular-nums"
              />
              <span className="shrink-0 text-footnote text-muted-foreground">{account?.currency}</span>
            </div>
          </SettingsRow>
          <SettingsRow label={draft.direction === "out" ? "What for" : "From"}>
            <Input
              aria-label={draft.direction === "out" ? "What for" : "From"}
              placeholder={draft.direction === "out" ? "Coffee, rent, a gift…" : "Salary, a refund…"}
              maxLength={80}
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              className="@sm:w-56"
            />
          </SettingsRow>
          <SettingsRow label="Category">
            <Select
              ariaLabel="Category"
              className="@sm:w-56"
              value={draft.category ?? NO_CATEGORY}
              options={[
                { value: NO_CATEGORY, label: "None" },
                ...EDITABLE_CATEGORIES.map((c) => ({ value: c, label: c })),
              ]}
              onChange={(c) => setDraft({ ...draft, category: c === NO_CATEGORY ? null : c })}
            />
          </SettingsRow>
          <SettingsRow label="Date">
            <DateField
              ariaLabel="Date"
              value={draft.date}
              max={todayISO()}
              onChange={(date) => date && setDraft({ ...draft, date })}
              className="w-full @sm:w-56"
            />
          </SettingsRow>
          {manual.length > 1 && (
            <SettingsRow label="Account">
              <Select
                ariaLabel="Account"
                className="@sm:w-56"
                value={draft.account_id}
                options={manual.map((a) => ({ value: a.id, label: a.name }))}
                onChange={(account_id) => setDraft({ ...draft, account_id })}
              />
            </SettingsRow>
          )}
        </SettingsSection>
        <Button type="submit" size="action" className="justify-center" disabled={busy || !valid}>
          {busy && <Loader2 className="animate-spin" />}
          {target.kind === "edit" ? "Save" : draft.direction === "out" ? "Add spending" : "Add money in"}
        </Button>
      </form>
    </div>
  );
}
