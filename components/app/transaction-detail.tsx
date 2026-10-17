"use client";

import { useState } from "react";
import { Check, ChevronDown, Flag, Info, Link2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/app/item-form-field";
import { ItemLink } from "@/components/app/item-link";
import { DetailSheet } from "@/components/app/detail-sheet";
import { SheetToolbar, useScrolled } from "@/components/app/sheet-toolbar";
import { SaveBar } from "@/components/app/save-bar";
import {
  REPORT_REASONS,
  type ExpenseTransaction,
  type ReportReason,
  type TransactionEdit,
  type TransactionReport,
} from "@/lib/bank-api";
import { formatPrice } from "@/lib/domain";
import { EDITABLE_CATEGORIES } from "@/lib/expense-categories";
import { displayName } from "@/lib/transaction-display";
import { cn } from "@/lib/utils";

export interface TransactionSubmission {
  edit: TransactionEdit | null;
  applyToSeries: boolean;
  report: TransactionReport | null;
}

const MAX_NOTE_LENGTH = 500;

function longDate(date: string): string {
  const [year, m, d] = date.split("-").map(Number);
  return new Date(year, m - 1, d).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function Fact({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="flex gap-3 py-1.5">
      <dt className="w-24 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-foreground">{value}</dd>
    </div>
  );
}

function SeriesScopeToggle({
  others,
  checked,
  onChange,
}: {
  others: number;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="tx-apply-series" className="flex min-w-0 flex-1 items-center gap-1.5 text-footnote text-foreground">
        Apply to {others} similar {others === 1 ? "payment" : "payments"}
      </label>
      <Popover>
        <PopoverTrigger
          aria-label="What does this do?"
          className="flex size-6 shrink-0 items-center justify-center rounded-full text-faint outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Info className="size-4" />
        </PopoverTrigger>
        <PopoverContent align="end" className="w-64 text-footnote text-muted-foreground">
          Updates every earlier payment in this group and labels future ones the same way. Turn off to change only this
          one.
        </PopoverContent>
      </Popover>
      <Switch id="tx-apply-series" checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function ReasonPicker({ value, onChange }: { value: ReportReason; onChange: (reason: ReportReason) => void }) {
  return (
    <div role="radiogroup" aria-label="What's wrong?" className="flex flex-wrap gap-1.5">
      {REPORT_REASONS.map((r) => (
        <button
          key={r.value}
          type="button"
          role="radio"
          aria-checked={value === r.value}
          onClick={() => onChange(r.value)}
          className={cn(
            "rounded-full border px-3 py-1.5 text-footnote outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
            value === r.value
              ? "border-accent bg-accent text-accent-foreground"
              : "border-border text-muted-foreground hover:bg-raised hover:text-foreground",
          )}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}

function TransactionDetailForm({
  tx,
  onClose,
  onSubmit,
}: {
  tx: ExpenseTransaction;
  onClose: () => void;
  onSubmit: (submission: TransactionSubmission) => void;
}) {
  const originalTitle = displayName(tx);
  const [title, setTitle] = useState(originalTitle);
  const [category, setCategory] = useState(tx.category ?? "");
  const [applyToSeries, setApplyToSeries] = useState(true);
  const [reporting, setReporting] = useState(false);
  // Null until the user picks one; until then it follows what they changed.
  const [pickedReason, setPickedReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");

  const trackedByItem = Boolean(tx.tracked_item_id);
  const similar = tx.series_id ? tx.series_size - 1 : 0;
  const debit = tx.credit_debit === "DBIT";

  const trimmedTitle = title.trim();
  const titleChanged = !trackedByItem && trimmedTitle !== "" && trimmedTitle !== originalTitle;
  const categoryChanged = category !== "" && category !== tx.category;
  const edit: TransactionEdit | null =
    titleChanged || categoryChanged
      ? { ...(titleChanged && { title: trimmedTitle }), ...(categoryChanged && { category }) }
      : null;

  const reason: ReportReason =
    pickedReason ?? (titleChanged ? "wrong_merchant" : categoryChanged ? "wrong_category" : "other");

  function submit() {
    const report: TransactionReport | null = reporting
      ? {
          reason,
          ...(note.trim() && { note: note.trim() }),
          ...(edit?.title && { suggested_title: edit.title }),
          ...(edit?.category && { suggested_category: edit.category }),
        }
      : null;
    if (edit || report) onSubmit({ edit, applyToSeries: similar > 0 && applyToSeries, report });
    onClose();
  }

  function reset() {
    setTitle(originalTitle);
    setCategory(tx.category ?? "");
    setApplyToSeries(true);
    setReporting(false);
    setPickedReason(null);
    setNote("");
  }

  const { scrolled, onScroll } = useScrolled();
  const submitLabel = reporting ? (edit ? "Save & report" : "Send report") : "Save";

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" onScroll={onScroll}>
        <SheetToolbar
          scrolled={scrolled}
          onClose={onClose}
          leading={<span className="pl-1 text-footnote text-muted-foreground">Transaction</span>}
        />
        <div className="flex flex-col gap-5 px-5 pb-6 pt-2 md:px-8">
          <div>
            <div className={cn("text-title2 font-semibold tabular-nums", debit ? "text-foreground" : "text-type-consumable")}>
              {debit ? "-" : "+"}
              {formatPrice(parseFloat(tx.amount), tx.currency)}
            </div>
            <div className="mt-1 break-words text-callout text-foreground">{originalTitle || "—"}</div>
            <div className="mt-0.5 text-footnote text-muted-foreground">
              {[tx.booking_date && longDate(tx.booking_date), tx.bank_name, tx.account_name, tx.status === "PDNG" && "Pending"]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </div>

          <dl className="rounded-lg border border-border bg-card/40 px-3 py-1.5 text-footnote">
            <Fact label="Counterparty" value={tx.counterparty_name} />
            <Fact label="Bank text" value={tx.description} />
            <Fact label={debit ? "To" : "From"} value={debit ? tx.creditor_iban : tx.debtor_iban} />
            <Fact
              label="Balance after"
              value={
                tx.balance_after_amount != null
                  ? formatPrice(parseFloat(tx.balance_after_amount), tx.balance_after_currency ?? tx.currency)
                  : null
              }
            />
          </dl>

          {trackedByItem ? (
            <div className="flex items-center gap-2 rounded-md border border-border bg-card/40 px-3 py-2.5">
              <Link2 className="size-3.5 shrink-0 text-faint" />
              <div className="min-w-0 flex-1 truncate text-footnote text-muted-foreground">
                Linked to &ldquo;{tx.tracked_item_name}&rdquo;
              </div>
              <ItemLink
                itemId={tx.tracked_item_id!}
                onOpen={onClose}
                className="shrink-0 text-caption text-accent hover:underline"
              >
                Edit item
              </ItemLink>
            </div>
          ) : (
            <Field label="Title" htmlFor="tx-title">
              <Input id="tx-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
            </Field>
          )}

          <Field label="Category" htmlFor="tx-category">
            <NativeSelect id="tx-category" className="w-full" value={category} onChange={(e) => setCategory(e.target.value)}>
              {!category && <NativeSelectOption value="">Uncategorized</NativeSelectOption>}
              {EDITABLE_CATEGORIES.map((c) => (
                <NativeSelectOption key={c} value={c}>
                  {c}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>

          {similar > 0 && <SeriesScopeToggle others={similar} checked={applyToSeries} onChange={setApplyToSeries} />}

          {tx.reported ? (
            <div className="flex items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-footnote text-muted-foreground">
              <Check className="size-4 shrink-0 text-accent" />
              Reported. Thanks for helping out.
            </div>
          ) : reporting ? (
            <section aria-label="Report a problem" className="flex flex-col gap-3 rounded-lg border border-border p-3">
              <div className="flex items-center gap-2 text-footnote font-medium text-foreground">
                <Flag className="size-4 shrink-0 text-accent" />
                What&rsquo;s wrong?
              </div>
              <ReasonPicker value={reason} onChange={setPickedReason} />
              <Textarea
                aria-label="Details (optional)"
                placeholder="Anything that helps, like what this shop really is (optional)"
                value={note}
                maxLength={MAX_NOTE_LENGTH}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
              />
              {edit && (
                <p className="text-caption text-muted-foreground">
                  Your fix goes with it:{" "}
                  <span className="text-foreground">{[edit.title, edit.category].filter(Boolean).join(" · ")}</span>
                </p>
              )}
            </section>
          ) : (
            <button
              type="button"
              onClick={() => setReporting(true)}
              className="flex w-full items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-left outline-none transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Flag className="size-4 shrink-0 text-accent" />
              <span className="min-w-0 flex-1">
                <span className="block text-footnote font-medium text-foreground">Wrong merchant or category?</span>
                <span className="block text-caption text-muted-foreground">
                  Tell us, and recognition gets better for everyone
                </span>
              </span>
              <ChevronDown className="size-4 shrink-0 text-faint" aria-hidden />
            </button>
          )}
        </div>
      </div>

      <div className="shrink-0 px-3 md:px-6" style={{ paddingBottom: "max(0.75rem, var(--safe-area-bottom))" }}>
        <SaveBar dirty={Boolean(edit) || reporting} saveLabel={submitLabel} onSave={submit} onReset={reset} />
      </div>
    </div>
  );
}

// Always mounted (closed) so the sheet can transition both ways; the form is
// keyed by transaction so its fields re-seed for each one opened.
export function TransactionDetailSheet({
  open,
  tx,
  onClose,
  onSubmit,
}: {
  open: boolean;
  tx: ExpenseTransaction | null;
  onClose: () => void;
  onSubmit: (tx: ExpenseTransaction, submission: TransactionSubmission) => void;
}) {
  return (
    <DetailSheet open={open} onOpenChange={(o) => !o && onClose()} title="Transaction">
      {tx && <TransactionDetailForm key={tx.id} tx={tx} onClose={onClose} onSubmit={(s) => onSubmit(tx, s)} />}
    </DetailSheet>
  );
}
