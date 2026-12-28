"use client";

import { useMemo, useState } from "react";
import { Download, Link2, Loader2, NotebookText, SearchX, Undo2, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import type { SortingState, Updater } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { DotMatrixLoader } from "@/components/ui/dot-matrix-loader";
import { DataTable, type DataTableColumn } from "@/components/app/data-table/data-table";
import { LoadError } from "@/components/app/load-error";
import { TransactionDetailSheet } from "@/components/app/transaction-detail";
import { editTarget, LogTransactionSheet, type LogTarget } from "@/components/app/log-transaction-sheet";
import { TransactionsFilterBar, type AccountOption } from "@/components/app/transactions-filter-bar";
import { useTransactionActions } from "@/components/app/use-transaction-actions";
import { useTransactionsPage } from "@/components/app/use-transactions-page";
import { dayLabel } from "@/components/app/balance-over-time";
import { GLASS } from "./glass";
import { downloadTransactions, getExpensesExport, type ExpenseTransaction } from "@/lib/bank-api";
import { formatPrice } from "@/lib/domain";
import { categoryColor, UNCATEGORIZED_COLOR } from "@/lib/expense-categories";
import {
  clearFilters,
  DEFAULT_FILTERS,
  hasActiveFilters,
  type ExpensesFilterState,
  type SortField,
} from "@/lib/expenses-filters";
import { displayName, fullyRefunded, refundLabel } from "@/lib/transaction-display";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { useLoadOnScroll } from "@/lib/use-load-on-scroll";
import { useRetained } from "@/lib/use-retained";
import { cn } from "@/lib/utils";

function signedAmount(tx: ExpenseTransaction) {
  return `${tx.credit_debit === "DBIT" ? "−" : "+"}${formatPrice(parseFloat(tx.amount), tx.currency)}`;
}

function amountClass(tx: ExpenseTransaction) {
  if (fullyRefunded(tx)) return "text-muted-foreground line-through";
  return tx.credit_debit === "DBIT" ? "text-foreground" : "text-type-consumable";
}

function CategoryLabel({ tx }: { tx: ExpenseTransaction }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-caption text-muted-foreground">
      <span
        className="size-2 shrink-0 rounded-full"
        style={{ backgroundColor: tx.category ? categoryColor(tx.category) : UNCATEGORIZED_COLOR }}
      />
      <span className="truncate">{tx.category ?? "Uncategorized"}</span>
    </span>
  );
}

function transactionColumns(open: (tx: ExpenseTransaction) => void, showBalance: boolean): DataTableColumn<ExpenseTransaction>[] {
  const columns: DataTableColumn<ExpenseTransaction>[] = [
    {
      id: "date",
      header: "Date",
      accessorFn: (tx) => tx.booking_date,
      sortDescFirst: true,
      meta: { headerClassName: "w-24", cellClassName: "whitespace-nowrap text-footnote text-muted-foreground" },
      cell: ({ row }) => (row.original.booking_date ? dayLabel(row.original.booking_date) : "—"),
    },
    {
      id: "merchant",
      header: "Merchant",
      accessorFn: (tx) => displayName(tx),
      sortDescFirst: false,
      meta: { cellClassName: "max-w-0 w-full" },
      // Stretched over the whole row (the <tr> is relative), so the row is
      // one real button without giving up table semantics.
      cell: ({ row }) => {
        const tx = row.original;
        return (
          <span className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => open(tx)}
              title={displayName(tx) || undefined}
              className="min-w-0 truncate text-left text-footnote text-foreground outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
            >
              {displayName(tx) || "—"}
            </button>
            <TransactionMarks tx={tx} onOpen={() => open(tx)} />
          </span>
        );
      },
    },
    {
      id: "category",
      header: "Category",
      accessorFn: (tx) => tx.category,
      sortDescFirst: false,
      meta: { cellClassName: "whitespace-nowrap" },
      cell: ({ row }) => <CategoryLabel tx={row.original} />,
    },
    {
      id: "amount",
      header: "Amount",
      accessorFn: (tx) => tx.amount,
      sortDescFirst: true,
      meta: { headerClassName: "text-right", cellClassName: "whitespace-nowrap text-right text-footnote tabular-nums" },
      cell: ({ row }) => <span className={amountClass(row.original)}>{signedAmount(row.original)}</span>,
    },
  ];
  if (showBalance) {
    columns.push({
      id: "balance",
      header: () => <span title="Balance after this transaction - a running total, so only in date order">Balance</span>,
      enableSorting: false,
      meta: {
        headerClassName: "text-right",
        cellClassName: "whitespace-nowrap text-right text-footnote tabular-nums text-muted-foreground",
      },
      cell: ({ row }) => {
        const tx = row.original;
        return tx.balance_after_amount != null
          ? formatPrice(parseFloat(tx.balance_after_amount), tx.balance_after_currency ?? tx.currency)
          : "—";
      },
    });
  }
  return columns;
}

const MARK_CLASS = "size-3.5 shrink-0 text-muted-foreground";

// An icon that explains itself on hover in the desktop table (onOpen). It
// sits above the row's stretched button, so it opens the row itself.
function Mark({ icon: Icon, label, text, onOpen }: { icon: LucideIcon; label: string; text: string; onOpen?: () => void }) {
  const icon = <Icon className={MARK_CLASS} aria-label={label} />;
  if (!onOpen) return icon;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="relative flex" onClick={onOpen} />}>{icon}</TooltipTrigger>
      <TooltipContent className="max-w-64 whitespace-pre-line">{text}</TooltipContent>
    </Tooltip>
  );
}

// Icons after the merchant: linked to an item, part of a refund, has a note.
function TransactionMarks({ tx, onOpen }: { tx: ExpenseTransaction; onOpen?: () => void }) {
  const refund = refundLabel(tx);
  return (
    <>
      {tx.tracked_item_id && <Link2 className={MARK_CLASS} aria-label="Linked to a tracked item" />}
      {refund && <Mark icon={Undo2} label={refund} text={refund} onOpen={onOpen} />}
      {tx.note && <Mark icon={NotebookText} label="Has a note" text={tx.note} onOpen={onOpen} />}
    </>
  );
}

// Two-line rows on a phone, where a multi-column table has no honest fit.
function TransactionRows({
  transactions,
  activeId,
  onOpen,
}: {
  transactions: ExpenseTransaction[];
  activeId: string | null;
  onOpen: (tx: ExpenseTransaction) => void;
}) {
  return (
    <ul className="-mx-(--card-spacing) flex flex-col divide-y divide-border/50">
      {transactions.map((tx) => (
        <li key={tx.id}>
          <button
            type="button"
            onClick={() => onOpen(tx)}
            className={cn(
              "flex w-full items-center gap-3 px-(--card-spacing) py-3 text-left transition-colors active:bg-raised",
              tx.id === activeId && "bg-raised",
            )}
          >
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className="min-w-0 truncate text-callout text-foreground">{displayName(tx) || "—"}</span>
                <TransactionMarks tx={tx} />
              </span>
              <span className="mt-0.5 flex items-center gap-1.5 text-caption text-muted-foreground">
                <CategoryLabel tx={tx} />
                <span className="shrink-0 text-faint">·</span>
                <span className="shrink-0">{tx.booking_date ? dayLabel(tx.booking_date) : "—"}</span>
              </span>
            </span>
            <span className={cn("shrink-0 text-callout tabular-nums", amountClass(tx))}>{signedAmount(tx)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

// Every transaction of the current Expenses view: filters, the list (loaded
// in chunks as it scrolls) and the sheets that edit a row.
export function TransactionsCard({
  filters,
  onFiltersChange,
  accounts,
  currency,
  converted,
  onChanged,
  className,
}: {
  filters: ExpensesFilterState;
  onFiltersChange: (next: ExpensesFilterState) => void;
  accounts: AccountOption[];
  // The view's currency: what amount filters compare in.
  currency: string;
  // Amounts mix currencies, so a running balance means nothing.
  converted: boolean;
  // A transaction changed: the figures above it are stale.
  onChanged: () => Promise<void> | void;
  className?: string;
}) {
  const isDesktop = useIsDesktop();
  const { transactions, setTransactions, nextCursor, loading, loadingMore, error, loadMore, refresh, retry } =
    useTransactionsPage(filters);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [logTarget, setLogTarget] = useState<LogTarget | null>(null);
  const [exporting, setExporting] = useState(false);
  const submitTransaction = useTransactionActions(setTransactions, refresh, onChanged);

  // A transaction logged by hand edits in full; a bank's only its category
  // and title.
  const openTx = (tx: ExpenseTransaction) => (tx.manual ? setLogTarget(editTarget(tx)) : setEditingTxId(tx.id));
  const editingTx = useMemo(() => transactions.find((t) => t.id === editingTxId) ?? null, [transactions, editingTxId]);
  const shownTx = useRetained(editingTx);
  const activeId = editingTxId ?? (logTarget?.kind === "edit" ? logTarget.id : null);

  const showBalance = filters.sort === "date" && !converted;
  const columns = useMemo(() => transactionColumns(openTx, showBalance), [showBalance]);
  const sorting: SortingState = [{ id: filters.sort, desc: filters.dir === "desc" }];
  function changeSorting(updater: Updater<SortingState>) {
    const [next] = typeof updater === "function" ? updater(sorting) : updater;
    // Turning a sort off falls back to the default: newest first.
    onFiltersChange(
      next
        ? { ...filters, sort: next.id as SortField, dir: next.desc ? "desc" : "asc" }
        : { ...filters, sort: DEFAULT_FILTERS.sort, dir: DEFAULT_FILTERS.dir },
    );
  }

  const sentinel = useLoadOnScroll<HTMLDivElement>(loadMore, Boolean(nextCursor) && !loading && !loadingMore && !error);

  async function handleExport() {
    setExporting(true);
    try {
      downloadTransactions(await getExpensesExport(filters));
    } catch {
      toast.error("Couldn't export transactions");
    } finally {
      setExporting(false);
    }
  }

  const empty = !loading && transactions.length === 0;
  const filtered = hasActiveFilters(filters);

  return (
    <>
    <Card className={cn(GLASS, className)}>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-caption2 font-medium uppercase tracking-widest text-faint">All transactions</h3>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Export filtered transactions"
            title="Export filtered transactions"
            onClick={handleExport}
            disabled={exporting}
          >
            {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
          </Button>
        </div>

        <TransactionsFilterBar accounts={accounts} filters={filters} onChange={onFiltersChange} currency={currency} />

        {error === "first" && transactions.length === 0 ? (
          <LoadError title="Couldn't load transactions" onRetry={retry} className="py-12" />
        ) : loading && transactions.length === 0 ? (
          <div className="flex items-center justify-center py-24 text-muted-foreground">
            <DotMatrixLoader size={24} />
          </div>
        ) : empty && filtered ? (
          <Empty className="py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchX />
              </EmptyMedia>
              <EmptyTitle>No matching transactions</EmptyTitle>
              <EmptyDescription>Try a wider date range or fewer filters.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="outline" size="lg" onClick={() => onFiltersChange(clearFilters(filters))}>
                Clear filters
              </Button>
            </EmptyContent>
          </Empty>
        ) : empty ? (
          <p className="py-12 text-center text-footnote text-muted-foreground">No transactions yet.</p>
        ) : (
          <div aria-busy={loading} className={cn("transition-opacity", loading && "pointer-events-none opacity-50")}>
            {error === "first" && (
              <div className="mb-3 flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-caption text-destructive">
                Couldn&apos;t refresh transactions.
                <button type="button" onClick={retry} className="underline">
                  Retry
                </button>
              </div>
            )}
            {isDesktop === false ? (
              <TransactionRows transactions={transactions} activeId={activeId} onOpen={openTx} />
            ) : (
              <TooltipProvider delay={300}>
                <div className="-mx-(--card-spacing) overflow-x-auto">
                  <DataTable
                    data={transactions}
                    columns={columns}
                    getRowId={(tx) => tx.id}
                    sorting={sorting}
                    onSortingChange={changeSorting}
                    activeRowId={activeId}
                    dense
                    className="[--table-inset:var(--card-spacing)]"
                  />
                </div>
              </TooltipProvider>
            )}

            <div ref={sentinel} className="flex min-h-10 items-center justify-center pt-3 text-caption text-faint">
              {loadingMore ? (
                <Loader2 className="size-4 animate-spin" aria-label="Loading more" />
              ) : error === "more" ? (
                <span className="text-destructive">
                  Couldn&apos;t load more.{" "}
                  <button type="button" onClick={retry} className="underline">
                    Retry
                  </button>
                </span>
              ) : !nextCursor ? (
                `${transactions.length} transaction${transactions.length === 1 ? "" : "s"}`
              ) : null}
            </div>
          </div>
        )}
      </CardContent>
    </Card>

      <LogTransactionSheet
        target={logTarget}
        onClose={() => setLogTarget(null)}
        onSaved={() => {
          refresh();
          onChanged();
        }}
      />
      <TransactionDetailSheet
        open={editingTx !== null}
        tx={shownTx}
        onClose={() => setEditingTxId(null)}
        onSubmit={submitTransaction}
        onRefundsChanged={() => {
          refresh();
          onChanged();
        }}
      />
    </>
  );
}
