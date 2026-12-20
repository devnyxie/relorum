"use client";

import { PageHeader } from "./page-header";
import { GLASS } from "./glass";
import { LoadError } from "@/components/app/load-error";
import { useCallback, useMemo, useState } from "react";
import { ChartCard } from "@/components/app/items-insights";
import { FlexibleCard } from "@/components/app/flexible-card";
import { FlexibleSheet } from "@/components/app/flexible-sheet";
import { FlexibleSetupSheet } from "@/components/app/flexible-setup-sheet";
import { SpentThisMonthCard } from "@/components/app/spent-this-month";
import { BalanceCard } from "@/components/app/balance-card";
import { BalanceSheet } from "@/components/app/balance-sheet";
import { WishlistWidget } from "@/components/app/wishlist/wishlist-widget";
import { DotMatrixLoader } from "@/components/ui/dot-matrix-loader";
import { TransactionsCard } from "@/components/app/transactions-card";
import { NoBankEmpty } from "@/components/app/no-bank-empty";
import { useAppState } from "@/lib/app-state";
import { useExpensesView } from "@/lib/use-expenses-view";
import { ExpensesTabs } from "@/components/app/expenses-tabs";
import { ManualAccountView } from "@/components/app/manual-account-view";
import { accountColor, accountLabel } from "@/lib/accounts-api";
import type { ExpensesSummary } from "@/lib/bank-api";
import { useAuth, usePrimaryCurrency } from "@/lib/auth-context";
import { useRetained } from "@/lib/use-retained";
import { useRememberedQuery } from "@/lib/use-remembered-query";
import { cn } from "@/lib/utils";
import { bankLabel } from "@/lib/bank-api";
import {
  filtersToSearchParams,
  parseFiltersFromSearchParams,
  type ExpensesFilterState,
} from "@/lib/expenses-filters";
import { breakdownByCategory } from "@/lib/category-breakdown";
import { CategoryWaffle } from "@/components/app/category-waffle";
import { CategoryTrendCard } from "@/components/app/category-trend-card";
import { type ChartId } from "@/components/app/chart-tooltip-activation";
import { BalanceOverTimeCard } from "@/components/app/balance-over-time";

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
  const { searchParams, setQuery, ready } = useRememberedQuery("expenses-view");
  const filters = useMemo(() => parseFiltersFromSearchParams(searchParams), [searchParams]);
  const setFilters = useCallback(
    (next: ExpensesFilterState) => setQuery(filtersToSearchParams(next)),
    [setQuery],
  );

  return (
    <main className="relative isolate flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <PageHeader section="expenses" column="5xl" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl p-6 pb-16">
          {ready ? <ExpensesView filters={filters} setFilters={setFilters} /> : <ExpensesSpinner />}
        </div>
      </div>
    </main>
  );
}

function ExpensesView({
  filters,
  setFilters,
}: {
  filters: ExpensesFilterState;
  setFilters: (next: ExpensesFilterState) => void;
}) {
  const { user } = useAuth();
  const currency = usePrimaryCurrency();
  const [flexibleOpen, setFlexibleOpen] = useState(false);
  const [balanceOpen, setBalanceOpen] = useState(false);
  const [paydayOpen, setPaydayOpen] = useState(false);
  const { wishes, money, refreshMoney, bankConnections, accounts } = useAppState();
  const flexible = money?.flexible ?? null;
  const flexibleSheet = useRetained(flexible && money ? { flexible, currency: money.currency } : null);

  // Each bank and each manual account is a view; with just one, the page is
  // that view, in its own currency. With more, each gets a tab after the
  // Overview (all of it, in the primary currency) unless the user hid it.
  const manualAccounts = useMemo(() => accounts.filter((a) => a.kind === "manual"), [accounts]);
  const showTabs = bankConnections.length + manualAccounts.length >= 2;
  const showOverview = showTabs && (user?.preferences.show_expenses_overview ?? true);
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
    ...bankConnections.map((b) => ({
      key: `bank:${b.id}`,
      label: bankLabel(b),
      colors: b.accounts.map((acc) => accountColor(acc.id, accounts)),
    })),
    ...manualAccounts.map((a) => ({ key: `manual:${a.id}`, label: a.name, colors: [accountColor(a.id, accounts)] })),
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
        })),
    [accounts],
  );
  // Flexible and wishes belong to the user, not to a bank.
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
  // Without a bank the Overview still has balances and wishes to show.
  const showPage = hasData || (isOverview && manualAccounts.length > 0);
  const pageLoading = summaryLoading && summary === null;

  return (
    <>
        {showTabs && (
          <ExpensesTabs tabs={tabs} active={activeTab} onChange={selectTab} />
        )}
        {activeManual ? (
          <ManualAccountView account={activeManual} activation={chartActivation} />
        ) : pageLoading ? (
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
                  setAside={parseFloat(summary.set_aside)}
                  currency={summary.currency}
                  primaryRate={summary.primary_rate}
                  breakdown={isOverview ? overviewBreakdown : undefined}
                  onOpen={isOverview ? () => setBalanceOpen(true) : undefined}
                />

                {showFlexible && (
                  <FlexibleCard
                    flexible={flexible}
                    status={money?.flexible_status ?? "not_enough_history"}
                    currency={money?.currency ?? summary.currency}
                    onOpen={() => setFlexibleOpen(true)}
                    onSetup={() => setPaydayOpen(true)}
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

            {summary && isOverview && (
              <BalanceSheet
                open={balanceOpen}
                onClose={() => setBalanceOpen(false)}
                balance={parseFloat(summary.current_balance)}
                setAside={parseFloat(summary.set_aside)}
                pending={parseFloat(summary.pending_amount)}
                currency={summary.currency}
                accounts={accounts}
                wishes={wishes}
              />
            )}
            {flexibleSheet && (
              <FlexibleSheet
                open={flexibleOpen}
                {...flexibleSheet}
                onClose={() => setFlexibleOpen(false)}
                onCushionSaved={refreshMoney}
                onEditPayday={() => {
                  setFlexibleOpen(false);
                  setPaydayOpen(true);
                }}
              />
            )}
            <FlexibleSetupSheet open={paydayOpen} onClose={() => setPaydayOpen(false)} />

            {showFlexible && (
              <div className="mt-3">
                <WishlistWidget variant="saving" />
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

            <TransactionsCard
              className="mt-4"
              filters={viewFilters}
              onFiltersChange={setFilters}
              accounts={accountOptions}
              currency={summary?.currency ?? currency}
              converted={summary?.converted ?? false}
              onChanged={refreshSummary}
            />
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
    </>
  );
}
