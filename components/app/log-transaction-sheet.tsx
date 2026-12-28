"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { MAX_TRANSACTION_NOTE_LENGTH, type Account, type LoggedTransactionInput } from "@/lib/accounts-api";
import { useAppState } from "@/lib/app-state";
import type { ExpenseTransaction } from "@/lib/bank-api";
import { EDITABLE_CATEGORIES } from "@/lib/expense-categories";
import { fetchSimilar, relabelTransaction, undoRelabel } from "@/lib/labels-api";
import { SAVE_TOAST_ID, saveWithFeedback } from "@/lib/save";
import { useConfirm } from "@/lib/use-confirm";
import { DateField } from "./date-field";
import { DetailSheet } from "./detail-sheet";
import { RefundSection } from "./refund-section";
import { SheetToolbar, useScrolled } from "./sheet-toolbar";
import { SettingsRow, SettingsSection } from "./settings/settings-list";

const todayISO = () => new Date().toLocaleDateString("en-CA");

// What the sheet opens on: a new transaction on an account, or one already
// logged.
export type LogTarget =
  { kind: "new"; accountId: string } | { kind: "edit"; id: string; input: LoggedTransactionInput };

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
      note: tx.note ?? "",
    },
  };
}

// onSaved: after a save or delete, before onClose; closing alone changes nothing.
export function LogTransactionSheet({
  target,
  onClose,
  onSaved,
}: {
  target: LogTarget | null;
  onClose: () => void;
  onSaved?: () => void;
}) {
  // Kept through the exit animation.
  const [shown, setShown] = useState(target);
  if (target && target !== shown) setShown(target);

  return (
    <DetailSheet open={target !== null} onOpenChange={(open) => !open && onClose()} title="Transaction">
      {shown && (
        <LogTransactionBody
          key={shown.kind === "edit" ? shown.id : `new-${shown.accountId}`}
          target={shown}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </DetailSheet>
  );
}

// How many other entries on its account have the edited entry's name, to
// change along with it.
function useSameNameEntries(target: LogTarget): number {
  const id = target.kind === "edit" ? target.id : null;
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!id) return;
    let live = true;
    fetchSimilar(id)
      .then((s) => live && setCount(s.by_name ? (s.options[0]?.count ?? 0) : 0))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [id]);
  return count;
}

function LogTransactionBody({
  target,
  onClose,
  onSaved,
}: {
  target: LogTarget;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const { accounts, logTransaction, editLoggedTransaction, deleteLoggedTransaction } = useAppState();
  const manual = accounts.filter((a) => a.kind === "manual");
  const initial: LoggedTransactionInput =
    target.kind === "edit"
      ? target.input
      : {
          account_id: target.accountId,
          direction: "out",
          amount: 0,
          date: todayISO(),
          title: "",
          category: null,
          note: "",
        };
  const [draft, setDraft] = useState(initial);
  const [amount, setAmount] = useState(target.kind === "edit" ? String(target.input.amount) : "");
  const [busy, setBusy] = useState(false);
  const { scrolled, onScroll } = useScrolled();
  const { confirm, dialog } = useConfirm();

  const sameName = useSameNameEntries(target);
  const [alsoSameName, setAlsoSameName] = useState(true);
  const original = target.kind === "edit" ? target.input : null;
  const relabel = original && {
    ...(draft.title.trim() !== original.title && draft.title.trim() !== "" && { title: draft.title.trim() }),
    ...(draft.category !== original.category && draft.category && { category: draft.category }),
  };
  const offerSameName = sameName > 0 && !!relabel && Object.keys(relabel).length > 0;

  const account: Account | undefined = manual.find((a) => a.id === draft.account_id);
  const parsed = Number(amount.replace(",", "."));
  const valid =
    amount.trim() !== "" && Number.isFinite(parsed) && parsed > 0 && draft.title.trim() !== "" && !!draft.date;

  async function save() {
    if (!valid) return;
    setBusy(true);
    const input = { ...draft, amount: parsed, title: draft.title.trim() };
    // The others are found by the name this one has now, so they go first.
    let batchId: string | null = null;
    const ok = await saveWithFeedback(
      async () => {
        if (target.kind !== "edit") return logTransaction(input);
        if (offerSameName && alsoSameName && relabel) {
          batchId = (
            await relabelTransaction(target.id, relabel, { match: "payee", exclude: [], overwrite: [], future: false })
          ).batch_id;
        }
        return editLoggedTransaction(target.id, input);
      },
      target.kind === "edit" ? "Couldn't save it" : "Couldn't add it",
    );
    if (ok && batchId) {
      const id: string = batchId;
      toast.success(`Updated ${sameName + 1} entries`, {
        id: SAVE_TOAST_ID,
        action: {
          label: "Undo",
          onClick: () => void saveWithFeedback(() => undoRelabel(id), "Couldn't undo it").then(() => onSaved?.()),
        },
      });
    }
    setBusy(false);
    if (ok) {
      onSaved?.();
      onClose();
    }
  }

  async function remove() {
    if (target.kind !== "edit") return;
    const ok = await confirm({
      title: `Delete ${target.input.title}?`,
      description: "Its amount comes off the account's balance history.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (ok && (await saveWithFeedback(() => deleteLoggedTransaction(target.id), "Couldn't delete it"))) {
      onSaved?.();
      onClose();
    }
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
          {offerSameName && original && (
            <label htmlFor="log-same-name" className="flex items-center gap-3 text-footnote text-foreground">
              <Checkbox id="log-same-name" checked={alsoSameName} onCheckedChange={setAlsoSameName} />
              Also change the {sameName === 1 ? "other entry" : `${sameName} other entries`} named “{original.title}”
            </label>
          )}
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
        {target.kind === "edit" && account && draft.direction === target.input.direction && (
          <RefundSection
            transactionId={target.id}
            purchase={target.input.direction === "out"}
            currency={account.currency}
            onChanged={onSaved}
          />
        )}
        <Textarea
          aria-label="Note"
          placeholder="Note: what exactly was it? (optional)"
          maxLength={MAX_TRANSACTION_NOTE_LENGTH}
          value={draft.note}
          onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          rows={2}
        />
        <Button type="submit" size="action" className="justify-center" disabled={busy || !valid}>
          {busy && <Loader2 className="animate-spin" />}
          {target.kind === "edit" ? "Save" : draft.direction === "out" ? "Add spending" : "Add money in"}
        </Button>
      </form>
    </div>
  );
}
