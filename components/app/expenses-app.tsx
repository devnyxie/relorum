"use client";

import { PageHeader } from "./page-header";
import { GLASS } from "./glass";
import { LoadError } from "@/components/app/load-error";
import { useCallback, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, RefreshCw, SearchX, Download, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription, EmptyContent } from "@/components/ui/empty";
import { ChartCard } from "@/components/app/items-insights";
import { FlexibleCard } from "@/components/app/flexible-card";
import { FlexibleSheet } from "@/components/app/flexible-sheet";
import { FlexibleSetupSheet } from "@/components/app/flexible-setup-sheet";
import { SpentThisMonthCard } from "@/components/app/spent-this-month";
import { BalanceCard } from "@/components/app/balance-card";
import { GoalsWidget } from "@/components/app/goals-widget";
import { SortSelect } from "@/components/app/item-list";
import { TransactionDetailSheet } from "@/components/app/transaction-detail";
import { recategorizeWithProgress } from "@/components/app/recategorize-progress";
import { useTransactionActions } from "@/components/app/use-transaction-actions";
import { displayName, truncateDisplayName } from "@/lib/transaction-display";
import { formatPrice } from "@/lib/domain";
import { DotMatrixLoader } from "@/components/ui/dot-matrix-loader";
import { SortableHeader } from "@/components/app/sortable-header";
import { TransactionsFilterBar } from "@/components/app/transactions-filter-bar";
import { NoBankEmpty } from "@/components/app/no-bank-empty";
import { useTransactionsPage } from "@/components/app/use-transactions-page";
import { useAppState } from "@/lib/app-state";
import { useExpensesView } from "@/lib/use-expenses-view";
import { ExpensesTabs } from "@/components/app/expenses-tabs";
import { ManualAccountView } from "@/components/app/manual-account-view";
import { accountColor, accountLabel } from "@/lib/accounts-api";
import type { ExpensesSummary } from "@/lib/bank-api";
import { useAuth, usePrimaryCurrency } from "@/lib/auth-context";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { useRetained } from "@/lib/use-retained";
import { cn } from "@/lib/utils";
import {
  bankLabel,
  downloadTransactions,
  getExpensesExport,
} from "@/lib/bank-api";
import {
  filtersToSearchParams,
  hasActiveFilters,
  parseFiltersFromSearchParams,
  PAGE_SIZE_OPTIONS,
  type ExpensesFilterState,
  type PageSize,
} from "@/lib/expenses-filters";
import { categoryColor, UNCATEGORIZED_COLOR } from "@/lib/expense-categories";
import { breakdownByCategory } from "@/lib/category-breakdown";
import { CategoryWaffle } from "@/components/app/category-waffle";
import { CategoryTrendCard } from "@/components/app/category-trend-card";
import { type ChartId } from "@/components/app/chart-tooltip-activation";
import { BalanceOverTimeCard, dayLabel } from "@/components/app/balance-over-time";

// A layout-mirroring skeleton reads as "loaded" the instant it appears,
// then the real content swap (different DOM, different measured chart
// widths) still reads as a jarring re-render on top of it - two visual
// events instead of one. Same spinner-then-fade-in this app already uses
// for the item detail page/sheet (see app/(app)/tracked/[id]/page.tsx)
// instead: one honest "loading" state, one clean transition into content.
function ExpensesSpinner() {
  // Not flex-1 - unlike item-detail's loading state, this renders inside a
  // plain padded div (the page's own scroll content), not a flex parent it
  // could grow to fill, so centering comes from padding instead of height.
  return (
    <div className="flex items-center justify-center py-24 text-muted-foreground">
      <DotMatrixLoader size={28} />
    </div>
  );
}

// Converted figures are approximate; an account no rate covers can't be
// added at all.
function currencyNote(summary: ExpensesSummary): string {
  const parts: string[] = [];
  if (summary.converted) {
    parts.push(`≈ Shown in ${summary.currency}, converted at ECB/NBP reference rates for each day; your bank's own rates differ.`);
  }
  if (summary.excluded_accounts === 1) parts.push("1 account is in a currency we can't convert yet, so it isn't included.");
  else if (summary.excluded_accounts > 1) parts.push(`${summary.excluded_accounts} accounts are in currencies we can't convert yet, so they aren't included.`);
  return parts.join(" ");
}

export function ExpensesApp() {
  const { user } = useAuth();
  const currency = usePrimaryCurrency();
  const [paydayOpen, setPaydayOpen] = useState(false);
  const [flexibleOpen, setFlexibleOpen] = useState(false);
  const { goals, openAddGoal, openGoalDetail, money, refreshMoney, bankConnections, accounts } = useAppState();
  const flexible = money?.flexible ?? null;
  const flexibleSheet = useRetained(flexible && money ? { flexible, currency: money.currency } : null);
  const isDesktop = useIsDesktop();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = useMemo(
    () => parseFiltersFromSearchParams(searchParams),
    [searchParams],
  );
  const setFilters = useCallback(
    (next: ExpensesFilterState) => {
      const qs = filtersToSearchParams(next).toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname],
  );

  // Each bank and each manual account is a view; with just one, the page is
  // that view, in its own currency. With more, each gets a tab after the
  // Overview (all of it, in the primary currency) unless the user hid it.
  const manualAccounts = useMemo(() => accounts.filter((a) => a.kind === "manual"), [accounts]);
  const showTabs = bankConnections.length + manualAccounts.length >= 2;
  const showOverview = showTabs && (user?.show_expenses_overview ?? true);
  const activeManual = useMemo(() => {
    const picked = manualAccounts.find((a) => a.id === filters.manual);
    if (picked && showTabs) return picked;
    if (!showTabs && bankConnections.length === 0) return manualAccounts[0] ?? null;
    if (showTabs && !showOverview && bankConnections.length === 0 && !filters.bank) return manualAccounts[0] ?? null;
    return null;
  }, [manualAccounts, filters.manual, filters.bank, showTabs, showOverview, bankConnections.length]);
  const activeBank = useMemo(() => {
    if (activeManual) return null;
    if (!showTabs) return bankConnections.length === 1 ? bankConnections[0].id : null;
    if (filters.bank && bankConnections.some((c) => c.id === filters.bank)) return filters.bank;
    return showOverview ? null : (bankConnections[0]?.id ?? null);
  }, [activeManual, showTabs, showOverview, filters.bank, bankConnections]);
  const tabs = [
    ...(showOverview ? [{ key: "overview", label: "Overview" }] : []),
    ...bankConnections.map((b) => ({ key: `bank:${b.id}`, label: bankLabel(b) })),
    ...manualAccounts.map((a) => ({ key: `manual:${a.id}`, label: a.name })),
  ];
  const activeTab = activeManual ? `manual:${activeManual.id}` : activeBank ? `bank:${activeBank}` : "overview";
  function selectTab(key: string) {
    const [kind, id] = key.split(":");
    setFilters({ ...filters, accounts: [], bank: kind === "bank" ? id : null, manual: kind === "manual" ? id : null });
  }
  const isOverview = activeBank === null && activeManual === null;
  // Where the Overview's balance sits, one entry per counted account.
  const overviewBreakdown = useMemo(
    () =>
      accounts
        .filter((a) => !a.excluded && a.balance != null)
        .map((a) => ({
          id: a.id,
          label: accountLabel(a, accounts),
          color: accountColor(a.id, accounts),
          amount: parseFloat(a.balance!),
          currency: a.currency,
          rate: a.primaryRate,
        })),
    [accounts],
  );
  // Flexible and goals belong to the user, not to a bank.
  const showFlexible = isOverview || !showTabs;
  const viewFilters = useMemo(() => ({ ...filters, bank: activeBank }), [filters, activeBank]);
  const { view: summary, loading: summaryLoading, failed: summaryFailed, refresh: refreshView } = useExpensesView(activeBank);
  const refreshSummary = useCallback(async () => {
    await Promise.all([refreshView(), refreshMoney()]);
  }, [refreshView, refreshMoney]);
  const accountOptions = useMemo(
    () =>
      bankConnections
        .filter((conn) => activeBank === null || conn.id === activeBank)
        .flatMap((conn) =>
          conn.accounts.map((acc) => ({ id: acc.id, label: `${bankLabel(conn)} · ${acc.name || acc.iban || "Account"}` })),
        ),
    [bankConnections, activeBank],
  );

  const [exporting, setExporting] = useState(false);
  const {
    transactions,
    setTransactions,
    nextCursor,
    loading: transactionsLoading,
    loadingMore,
    error: transactionsError,
    loadMore,
    reload: reloadTransactions,
  } = useTransactionsPage(viewFilters, Boolean(user));
  const [recategorizing, setRecategorizing] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const editingTx = useMemo(
    () => transactions.find((t) => t.id === editingTxId) ?? null,
    [transactions, editingTxId],
  );
  const shownTx = useRetained(editingTx);
  const submitTransaction = useTransactionActions(transactions, setTransactions, refreshSummary);

  async function handleLoadMore() {
    try {
      await loadMore();
    } catch {
      toast.error("Couldn't load more transactions");
    }
  }

  async function handleRecategorize() {
    setRecategorizing(true);
    const run = await recategorizeWithProgress();
    setRecategorizing(false);
    if (run?.status === "succeeded") await Promise.all([refreshSummary(), reloadTransactions()]);
  }

  async function handleExport() {
    setExporting(true);
    try {
      downloadTransactions(await getExpensesExport(viewFilters));
    } catch {
      toast.error("Couldn't export transactions");
    } finally {
      setExporting(false);
    }
  }

  const monthBreakdown = useMemo(
    () => breakdownByCategory(summary?.by_category ?? []),
    [summary],
  );

  const balanceData = useMemo(() => {
    if (!summary) return [];
    return summary.balance_history.map((p) => ({ date: p.date, balance: parseFloat(p.balance) }));
  }, [summary]);

  const [activeChartId, setActiveChartId] = useState<ChartId | null>(null);
  const chartActivation = { activeChartId, onActivate: setActiveChartId };

  // Gated on the all-time flag, not this month's count nor the (filtered)
  // transactions list - filtering the table to zero matches must not be
  // mistaken for "no bank connected" and hide the whole page; see the
  // table's own "no results for these filters" state below for that case.
  const hasData = summary?.has_transactions ?? false;
  // Without a bank the Overview still has balances and goals to show.
  const showPage = hasData || (isOverview && manualAccounts.length > 0);
  const pageLoading = summaryLoading && summary === null;
  // A running balance across accounts in different currencies means
  // nothing, so it shows only for one currency's chronological list.
  const showBalanceColumn = filters.sort === "date" && !summary?.converted;
  const noFilterResults =
    !transactionsLoading &&
    transactions.length === 0 &&
    hasActiveFilters(filters);

  return (
    <main className="relative isolate flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      {/* shrink-0 + its own translucent material, pinned above the
          independently-scrolling content below - was previously scrolling
          away with the page (overflow-auto lived on <main> itself, not a
          nested wrapper), the one page in the app that didn't follow
          home-view.tsx/items-view.tsx's sticky-header shape. */}
      <PageHeader title="Expenses">
        {/* Only bank transactions have categories. */}
        {bankConnections.length > 0 && !activeManual && (
        <Button
          variant="outline"
          size="sm"
          onClick={handleRecategorize}
          disabled={recategorizing || !user}
          // Firefox (and forks like Zen) restore a button's disabled/focus
          // DOM state from the previous page load across a refresh, which
          // can race ahead of the fresh SSR markup - a real, harmless,
          // Firefox-only hydration mismatch confirmed not caused by our own
          // state (deterministic client/server values; reproduces with zero
          // extensions but only after repeated reloads, never in a fresh
          // automated browser context).
          suppressHydrationWarning
        >
          {recategorizing ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <RefreshCw className="size-3.5" />
          )}
          Re-categorize
        </Button>
        )}
      </PageHeader>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl p-6 pb-16">
        {showTabs && (
          <ExpensesTabs tabs={tabs} active={activeTab} onChange={selectTab} />
        )}
        {activeManual ? (
                    status={money?.flexible_status ?? "not_enough_history"}
          <ManualAccountView account={activeManual} activation={chartActivation} />
        ) : pageLoading ? (
                    onSetup={() => setPaydayOpen(true)}
          <ExpensesSpinner />
        ) : summaryFailed && summary === null ? (
          <LoadError title="Couldn't load your expenses" onRetry={refreshSummary} className="py-16" />
        ) : !showPage ? (
          <NoBankEmpty
            className="py-16"
            title="No expenses yet"
            description="Connect your bank to see where your money goes."
          />
        ) : (
          <div>
            {/* Nothing here is projected: Balance is real, Flexible comes
                from the server (server/expenses/flexible.go, where the
                reasoning and the payday-stability tests live). */}
            {/* Flexible belongs to the user, not to a bank: the Overview
                shows it, or the bank's page when it's the only one. */}
            {summary && (
              <div className={cn("grid grid-cols-1 gap-3", showFlexible ? "md:grid-cols-3" : "md:grid-cols-2")}>
                <BalanceCard
                  balance={parseFloat(summary.current_balance)}
                  pending={parseFloat(summary.pending_amount)}
                onEditPayday={() => {
                  setFlexibleOpen(false);
                  setPaydayOpen(true);
                }}
                  goals={parseFloat(summary.goals_reserve)}
                  currency={summary.currency}
            <FlexibleSetupSheet open={paydayOpen} onClose={() => setPaydayOpen(false)} />
                  primaryRate={summary.primary_rate}
                  breakdown={isOverview ? overviewBreakdown : undefined}
                />

                {showFlexible && (
                  <FlexibleCard
                    flexible={flexible}
                    currency={money?.currency ?? summary.currency}
                    onOpen={() => setFlexibleOpen(true)}
                  />
                )}

                <SpentThisMonthCard
                  amount={parseFloat(summary.this_month_spend)}
                  changePercent={summary.spend_change_percent}
                  currency={summary.currency}
                  primaryRate={summary.primary_rate}
                />
              </div>
            )}
            {summary && (summary.converted || summary.excluded_accounts > 0) && (
              <p className="mt-3 text-footnote text-muted-foreground">{currencyNote(summary)}</p>
            )}

            {flexibleSheet && (
              <FlexibleSheet
                open={flexibleOpen}
                {...flexibleSheet}
                onClose={() => setFlexibleOpen(false)}
                onCushionSaved={refreshMoney}
              />
            )}

            {showFlexible && (
              <div className="mt-3">
                <GoalsWidget
                  goals={goals}
                  onOpen={openGoalDetail}
                  onNew={openAddGoal}
                />
              </div>
            )}
            {hasData ? (
            <>
            <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
              <ChartCard title="By category this month" className={GLASS}>
                {monthBreakdown.slices.length === 0 ? (
                  <p className="py-6 text-center text-footnote text-muted-foreground">
                    {summary?.month_transaction_count === 0
                      ? `No transactions synced for ${new Date().toLocaleString(undefined, { month: "long" })} yet.`
                      : "Nothing categorized yet."}
                  </p>
                ) : (
                  <CategoryWaffle breakdown={monthBreakdown} currency={summary?.currency ?? currency} />
                )}
              </ChartCard>

              <CategoryTrendCard
                trend={summary?.monthly_trend ?? []}
                currency={summary?.currency ?? currency}
                activation={chartActivation}
                className={GLASS}
              />
            </div>

            {balanceData.length > 1 && (
              <BalanceOverTimeCard
                points={balanceData}
                currency={summary?.currency ?? currency}
                activation={chartActivation}
                className={cn("mt-4", GLASS)}
              />
            )}

            <Card className={cn("mt-4", GLASS)}>
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-caption2 font-medium uppercase tracking-widest text-faint">
                  All transactions
                </h3>
                <div className="flex items-center gap-1">
                  <SortSelect
                    ariaLabel="Rows per page"
                    value={String(filters.limit)}
                    options={PAGE_SIZE_OPTIONS.map((n) => ({
                      key: String(n),
                      label: `${n} / page`,
                    }))}
                    onChange={(v) =>
                      setFilters({ ...filters, limit: Number(v) as PageSize })
                    }
                  />
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Export filtered transactions"
                    title="Export filtered transactions"
                    onClick={handleExport}
                    disabled={exporting}
                  >
                    {exporting ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Download className="size-4" />
                    )}
                  </Button>
                </div>
              </div>

              <TransactionsFilterBar
                accounts={accountOptions}
                filters={filters}
                onChange={setFilters}
                currency={summary?.currency ?? currency}
              />

              <div className="flex min-h-112 flex-col">
              {noFilterResults ? (
                  <Empty className="py-12">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <SearchX />
                      </EmptyMedia>
                      <EmptyTitle>No matching transactions</EmptyTitle>
                      <EmptyDescription>Try a wider date range or fewer filters.</EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                      <Button
                        variant="outline"
                        size="lg"
                        onClick={() =>
                          setFilters({
                            ...filters,
                            categories: [],
                            q: "",
                            dateFrom: "",
                            dateTo: "",
                            amountMin: "",
                            amountMax: "",
                            direction: undefined,
                            reported: undefined,
                          })
                        }
                      >
                        Clear filters
                      </Button>
                    </EmptyContent>
                  </Empty>
                ) : isDesktop === false ? (
                  // Stacked rows, not a scrolling table - a multi-column
                  // table has no honest phone-width equivalent (iOS itself
                  // never uses one; Wallet/Mail-style two-line rows are
                  // the native pattern). The whole row opens the
                  // transaction's detail sheet, same as the desktop table.
                  <ul className="flex flex-col divide-y divide-border/50">
                    {transactions.map((tx) => (
                      <li key={tx.id}>
                        <button
                          type="button"
                          onClick={() => setEditingTxId(tx.id)}
                          className="flex w-full items-center gap-3 py-3 text-left active:opacity-70"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              {tx.tracked_item_id && (
                                <Link2
                                  className="size-3 shrink-0 text-muted-foreground"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="min-w-0 flex-1 truncate text-callout text-foreground">
                                {truncateDisplayName(displayName(tx)) || "—"}
                              </span>
                            </span>
                            <span className="mt-0.5 flex items-center gap-1.5 text-caption text-muted-foreground">
                              <span
                                className="size-1.5 shrink-0 rounded-full"
                                style={{
                                  backgroundColor: tx.category
                                    ? categoryColor(tx.category)
                                    : UNCATEGORIZED_COLOR,
                                }}
                              />
                              <span className="truncate">{tx.category ?? "Uncategorized"}</span>
                              <span className="shrink-0 text-faint">·</span>
                              <span className="shrink-0">
                                {tx.booking_date ? dayLabel(tx.booking_date) : "—"}
                              </span>
                            </span>
                          </div>
                          <span
                            className={cn(
                              "shrink-0 text-callout tabular-nums",
                              tx.credit_debit === "DBIT" ? "text-foreground" : "text-type-consumable",
                            )}
                          >
                            {tx.credit_debit === "DBIT" ? "-" : "+"}
                            {formatPrice(parseFloat(tx.amount), tx.currency)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-footnote">
                      <thead>
                        <tr>
                          <SortableHeader
                            field="date"
                            label="Date"
                            filters={filters}
                            onChange={setFilters}
                          />
                          <SortableHeader
                            field="merchant"
                            label="Merchant"
                            filters={filters}
                            onChange={setFilters}
                          />
                          <SortableHeader
                            field="category"
                            label="Category"
                            filters={filters}
                            onChange={setFilters}
                          />
                          <SortableHeader
                            field="amount"
                            label="Amount"
                            filters={filters}
                            onChange={setFilters}
                            align="right"
                          />
                          {showBalanceColumn && (
                            <th
                              className="whitespace-nowrap border-b border-border py-1.5 pl-3 text-right text-caption2 font-medium uppercase tracking-wide text-faint"
                              title="Balance after this transaction - only shown in date order, since it's a running total"
                            >
                              Balance
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {transactions.map((tx) => (
                          <tr
                            key={tx.id}
                            className="relative cursor-pointer transition-colors hover:bg-raised/60 last:[&_td]:border-b-0"
                          >
                            <td className="whitespace-nowrap border-b border-border/50 py-1.5 pr-3 text-muted-foreground">
                              {tx.booking_date ? dayLabel(tx.booking_date) : "—"}
                            </td>
                            <td
                              className="border-b border-border/50 py-1.5 pr-3 text-foreground"
                              title={
                                tx.clean_merchant_name_manual
                                  ? "Manually set"
                                  : undefined
                              }
                            >
                              <span className="inline-flex w-full items-center gap-1.5">
                                {tx.tracked_item_id && (
                                  <Link2
                                    className="size-3 shrink-0 text-muted-foreground"
                                    aria-label="Tracked automatically from a linked item"
                                  />
                                )}
                                {/* Stretched over the whole row (the <tr> is
                                    relative), so the row is one real button
                                    without giving up table semantics. */}
                                <button
                                  type="button"
                                  onClick={() => setEditingTxId(tx.id)}
                                  className="min-w-0 flex-1 truncate text-left outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring"
                                  title={displayName(tx) || undefined}
                                >
                                  {truncateDisplayName(displayName(tx)) || "—"}
                                </button>
                              </span>
                            </td>
                            <td
                              className="whitespace-nowrap border-b border-border/50 py-1.5 pr-3"
                              title={
                                tx.category_manual ? "Manually set" : undefined
                              }
                            >
                              <span className="inline-flex items-center gap-1.5 text-caption text-muted-foreground">
                                <span
                                  className="size-2 shrink-0 rounded-full"
                                  style={{
                                    backgroundColor: tx.category
                                      ? categoryColor(tx.category)
                                      : UNCATEGORIZED_COLOR,
                                  }}
                                />
                                {tx.category ?? "Uncategorized"}
                              </span>
                            </td>
                            <td
                              className={`whitespace-nowrap border-b border-border/50 py-1.5 text-right tabular-nums ${
                                tx.credit_debit === "DBIT"
                                  ? "text-foreground"
                                  : "text-type-consumable"
                              }`}
                            >
                              {tx.credit_debit === "DBIT" ? "-" : "+"}
                              {formatPrice(parseFloat(tx.amount), tx.currency)}
                            </td>
                            {showBalanceColumn && (
                              <td
                                className="whitespace-nowrap border-b border-border/50 py-1.5 pl-3 text-right tabular-nums text-muted-foreground"
                                title="Balance after this transaction"
                              >
                                {tx.balance_after_amount != null
                                  ? formatPrice(
                                      parseFloat(tx.balance_after_amount),
                                      tx.balance_after_currency ?? currency,
                                    )
                                  : "—"}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

              </div>

                {transactionsError && (
                  <div className="mt-3 flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-caption text-destructive">
                    Couldn&apos;t load transactions.
                    <button
                      type="button"
                      onClick={reloadTransactions}
                      className="underline"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {transactions.length > 0 && !noFilterResults && (
                  <p className="mt-3 text-center text-caption text-faint">
                    Showing {transactions.length} transaction{transactions.length === 1 ? "" : "s"}
                    {nextCursor ? " - there are more" : ""}
                  </p>
                )}

                {nextCursor && !noFilterResults && (
                  <div className="mt-4 flex justify-end">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleLoadMore}
                      disabled={loadingMore}
                    >
                      {loadingMore && (
                        <Loader2 className="size-3.5 animate-spin" />
                      )}
                      Load more
                    </Button>
                  </div>
                )}
            </CardContent>
            </Card>
            </>
            ) : (
              <NoBankEmpty
                className="mt-4 py-12"
                title="No spending to show"
                description="Connect your bank to see categories, trends and every transaction."
              />
            )}
          </div>
        )}
        </div>
      </div>
      <TransactionDetailSheet
        open={editingTx !== null}
        tx={shownTx}
        onClose={() => setEditingTxId(null)}
        onSubmit={submitTransaction}
      />
    </main>
  );
}
