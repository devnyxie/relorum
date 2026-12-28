"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, ChevronLeft, Flag, Link2, WandSparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApplyToPanel, ScopeSummaryRow } from "@/components/app/apply-to-panel";
import { Field } from "@/components/app/item-form-field";
import { NoteField } from "@/components/app/note-field";
import { RefundSection } from "@/components/app/refund-section";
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
import { labelRulesHref, type LabelScope } from "@/lib/labels-api";
import { displayName } from "@/lib/transaction-display";
import { useConfirm } from "@/lib/use-confirm";
import { useLabelScope } from "@/lib/use-label-scope";
import { cn } from "@/lib/utils";

export interface TransactionSubmission {
  edit: TransactionEdit | null;
  // The similar payments the edit reaches too; null for this one alone.
  scope: LabelScope | null;
  report: TransactionReport | null;
  // The new note, "" to remove it; null when unchanged.
  note: string | null;
}

const MAX_REPORT_DETAILS_LENGTH = 500;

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

// Past this many payments a relabel asks first.
const CONFIRM_ABOVE = 200;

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
  onRefundsChanged,
}: {
  tx: ExpenseTransaction;
  onClose: () => void;
  onRefundsChanged: () => void;
  onSubmit: (submission: TransactionSubmission) => void;
}) {
  const originalTitle = displayName(tx);
  const [title, setTitle] = useState(originalTitle);
  const [category, setCategory] = useState(tx.category ?? "");
  const scope = useLabelScope(tx.id, !tx.manual);
  const [view, setView] = useState<"form" | "scope">("form");
  const { confirm, dialog } = useConfirm();
  const [reporting, setReporting] = useState(false);
  // Null until the user picks one; until then it follows what they changed.
  const [pickedReason, setPickedReason] = useState<ReportReason | null>(null);
  const [reportDetails, setReportDetails] = useState("");
  const [note, setNote] = useState(tx.note ?? "");

  const trackedByItem = Boolean(tx.tracked_item_id);
  const debit = tx.credit_debit === "DBIT";

  const trimmedTitle = title.trim();
  const titleChanged = !trackedByItem && trimmedTitle !== "" && trimmedTitle !== originalTitle;
  const categoryChanged = category !== "" && category !== tx.category;
  const edit: TransactionEdit | null =
    titleChanged || categoryChanged
      ? {
          ...(titleChanged && { title: trimmedTitle }),
          ...(categoryChanged && { category }),
        }
      : null;

  const noteChanged = note.trim() !== (tx.note ?? "");

  const reason: ReportReason =
    pickedReason ?? (titleChanged ? "wrong_merchant" : categoryChanged ? "wrong_category" : "other");

  async function submit() {
    const report: TransactionReport | null = reporting
      ? {
          reason,
          ...(reportDetails.trim() && { note: reportDetails.trim() }),
          ...(edit?.title && { suggested_title: edit.title }),
          ...(edit?.category && { suggested_category: edit.category }),
        }
      : null;
    const labelScope = edit ? scope.scope : null;
    const reach = labelScope ? scope.others + 1 : 1;
    if (
      reach > CONFIRM_ABOVE &&
      !(await confirm({
        title: `Update ${reach.toLocaleString()} payments?`,
        description: "They all take the new label. You can undo it right after.",
        confirmLabel: "Update them",
      }))
    ) {
      return;
    }
    if (edit || report || noteChanged) {
      onSubmit({
        edit,
        scope: labelScope,
        report,
        note: noteChanged ? note.trim() : null,
      });
    }
    onClose();
  }

  function reset() {
    setTitle(originalTitle);
    setCategory(tx.category ?? "");
    scope.reset();
    setView("form");
    setReporting(false);
    setPickedReason(null);
    setReportDetails("");
    setNote(tx.note ?? "");
  }

  const { scrolled, onScroll } = useScrolled();
  const submitLabel = reporting ? (edit ? "Save & report" : "Send report") : "Save";

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" onScroll={onScroll}>
        <SheetToolbar
          scrolled={scrolled}
          onClose={onClose}
          leading={
            view === "scope" ? (
              <Button variant="ghost" size="sm" onClick={() => setView("form")}>
                <ChevronLeft />
                Apply to
              </Button>
            ) : (
              <span className="pl-1 text-footnote text-muted-foreground">Transaction</span>
            )
          }
        />
        {view === "scope" ? (
          <div className="px-5 pb-6 pt-2 md:px-8">
            <ApplyToPanel tx={tx} scope={scope} edit={edit} />
          </div>
        ) : (
          <div className="flex flex-col gap-5 px-5 pb-6 pt-2 md:px-8">
            <div>
              <div
                className={cn(
                  "text-title2 font-semibold tabular-nums",
                  debit ? "text-foreground" : "text-type-consumable",
                )}
              >
                {debit ? "-" : "+"}
                {formatPrice(parseFloat(tx.amount), tx.currency)}
              </div>
              <div className="mt-1 break-words text-callout text-foreground">{originalTitle || "—"}</div>
              <div className="mt-0.5 text-footnote text-muted-foreground">
                {[
                  tx.booking_date && longDate(tx.booking_date),
                  tx.bank_name,
                  tx.account_name,
                  tx.status === "PDNG" && "Pending",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>

            <RefundSection transactionId={tx.id} purchase={debit} currency={tx.currency} onChanged={onRefundsChanged} />

            <NoteField value={note} onChange={setNote} placeholder="What was this? e.g. running shoes + socks" />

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
              <Select
                id="tx-category"
                value={category}
                placeholder="Uncategorized"
                options={EDITABLE_CATEGORIES.map((c) => ({
                  value: c,
                  label: c,
                }))}
                onChange={setCategory}
              />
            </Field>

            {edit && scope.available && <ScopeSummaryRow scope={scope} onOpen={() => setView("scope")} />}

            {tx.label_rule_id && (
              <p className="flex items-center gap-1.5 text-caption text-muted-foreground">
                <WandSparkles className="size-3.5 shrink-0 text-faint" aria-hidden />
                Labelled by your rule.
                <Link href={labelRulesHref(tx.label_rule_id)} onClick={onClose} className="text-accent hover:underline">
                  Manage
                </Link>
              </p>
            )}

            {tx.reported ? (
              <div className="flex items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-footnote text-muted-foreground">
                <Check className="size-4 shrink-0 text-accent" />
                Reported. Thanks for helping out.
              </div>
            ) : reporting ? (
              <section
                aria-label="Report a problem"
                className="flex flex-col gap-3 rounded-lg border border-border p-3"
              >
                <div className="flex items-center gap-2 text-footnote font-medium text-foreground">
                  <Flag className="size-4 shrink-0 text-accent" />
                  What&rsquo;s wrong?
                </div>
                <ReasonPicker value={reason} onChange={setPickedReason} />
                <Textarea
                  aria-label="Details (optional)"
                  placeholder="Anything that helps, like what this shop really is (optional)"
                  value={reportDetails}
                  maxLength={MAX_REPORT_DETAILS_LENGTH}
                  onChange={(e) => setReportDetails(e.target.value)}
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
                    Flag it for whoever runs this Relorum
                  </span>
                </span>
                <ChevronDown className="size-4 shrink-0 text-faint" aria-hidden />
              </button>
            )}
          </div>
        )}
      </div>
      {dialog}

      <div className="shrink-0 px-3 md:px-6" style={{ paddingBottom: "max(0.75rem, var(--safe-area-bottom))" }}>
        <SaveBar
          dirty={Boolean(edit) || reporting || noteChanged}
          saveLabel={submitLabel}
          onSave={submit}
          onReset={reset}
        />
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
  onRefundsChanged,
}: {
  open: boolean;
  tx: ExpenseTransaction | null;
  onClose: () => void;
  onSubmit: (tx: ExpenseTransaction, submission: TransactionSubmission) => void;
  // A refund was linked or unlinked: rows and spending figures are stale.
  onRefundsChanged: () => void;
}) {
  return (
    <DetailSheet open={open} onOpenChange={(o) => !o && onClose()} title="Transaction">
      {tx && (
        <TransactionDetailForm
          key={tx.id}
          tx={tx}
          onClose={onClose}
          onSubmit={(s) => onSubmit(tx, s)}
          onRefundsChanged={onRefundsChanged}
        />
      )}
    </DetailSheet>
  );
}
