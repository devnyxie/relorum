"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";
import { Loader2, RefreshCw, Receipt, Pencil, Download, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { ChartCard, StatTile } from "@/components/app/items-insights";
import { SortSelect } from "@/components/app/item-list";
import { Skeleton } from "@/components/ui/skeleton";
import { SortableHeader } from "@/components/app/sortable-header";
import { TransactionsFilterBar } from "@/components/app/transactions-filter-bar";
import { useTransactionsPage } from "@/components/app/use-transactions-page";
import { useAuth } from "@/lib/auth-context";
import {
  downloadTransactions,
  getExpensesExport,
  getExpensesSummary,
  recategorizeExpenses,
  reportTransaction,
  updateTransaction,
  type ExpenseTransaction,
  type ExpensesSummary,
} from "@/lib/bank-api";
import {
  filtersToSearchParams,
  hasActiveFilters,
  parseFiltersFromSearchParams,
  PAGE_SIZE_OPTIONS,
  type ExpensesFilterState,
  type PageSize,
} from "@/lib/expenses-filters";
import {
  CATEGORY_ORDER,
  categoryColor,
  categoryKey,
  EDITABLE_CATEGORIES,
  UNCATEGORIZED_COLOR,
} from "@/lib/expense-categories";

// Literal hex, not var(--color-chart-balance) - keep in sync with
// app/globals.css's --chart-balance.
const CHART_BALANCE_COLOR = "#6fae87";

// Only "Bills & Subscriptions" doesn't fit the "By category" bar chart's
// YAxis at a reasonable width - shortened just for that tick label, full
// name stays in the tooltip.
const CATEGORY_SHORT_LABELS: Record<string, string> = {
  "Bills & Subscriptions": "Bills & Subs",
};

// The name as actually shown in the table (cleaned up for display) - used
// as the edit input's starting value too, so editing starts from what the
// user sees rather than the raw, un-stripped counterparty text.
function displayName(tx: Pick<ExpenseTransaction, "clean_merchant_name" | "counterparty_name" | "description">): string {
  return tx.clean_merchant_name || tx.counterparty_name || tx.description || "";
}

const TREND_CHART_CONFIG: ChartConfig = {
  ...Object.fromEntries(
    CATEGORY_ORDER.map((category) => [
      categoryKey(category),
      { label: category, color: categoryColor(category) },
    ]),
  ),
  uncategorized: { label: "Other", color: UNCATEGORIZED_COLOR },
};

function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1, 1).toLocaleDateString(undefined, { month: "short" });
}

function dayLabel(date: string): string {
  const [year, m, d] = date.split("-").map(Number);
  return new Date(year, m - 1, d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// Compact axis ticks ("11k" instead of "10942.23") - Intl's "compact"
// notation handles the rounding/suffix, we just strip the currency bits.
function compactAmount(value: number): string {
  return new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(
    value,
  );
}

function BalanceTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload: { date: string; balance: number; currency: string } }[];
}) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <div className="font-medium text-foreground">{dayLabel(point.date)}</div>
      <div className="mt-1 flex items-center justify-between gap-3">
        <span className="text-muted-foreground">Balance</span>
        <span className="font-mono font-medium tabular-nums text-foreground">
          {point.balance.toLocaleString()} {point.currency}
        </span>
      </div>
    </div>
  );
}

// Mirrors the loaded layout's shape (3 stat tiles, two chart cards, a
// transactions table) so nothing jumps once real data swaps in.
function ExpensesSkeleton() {
  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-1.5 rounded-xl border border-border p-4">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-6 w-20" />
          </div>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Skeleton className="h-[220px] w-full rounded-xl" />
        <Skeleton className="h-[220px] w-full rounded-xl" />
      </div>

      <Skeleton className="mt-4 h-[280px] w-full rounded-xl" />
    </>
  );
}

// Hand-rolled fixed-overlay modal, matching add-item-modal.tsx's pattern
// (not the Base UI Menu/Dialog primitives) - a plain form is simpler here
// than a dropdown, and edits are still saved per-field (title, category)
// exactly like the inline editors this replaced, just launched from one
// button instead of two.
function TransactionEditModal({
  tx,
  onClose,
  onSaveTitle,
  onSaveCategory,
  onReport,
}: {
  tx: ExpenseTransaction;
  onClose: () => void;
  onSaveTitle: (title: string) => void;
  onSaveCategory: (category: string) => void;
  onReport: () => void;
}) {
  const [title, setTitle] = useState(displayName(tx));
  const [category, setCategory] = useState(tx.category ?? "");

  function handleSave() {
    const trimmed = title.trim();
    if (trimmed && trimmed !== displayName(tx)) {
      onSaveTitle(trimmed);
    }
    if (category && category !== tx.category) {
      onSaveCategory(category);
    }
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-background/70 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Edit transaction"
        className="relative w-full max-w-sm rounded-xl border border-border bg-popover p-5 duration-150 animate-in fade-in zoom-in-95"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[15px] font-medium text-foreground">Edit transaction</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wide text-faint">Title</span>
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground focus:border-accent focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wide text-faint">
              Category
            </span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground focus:border-accent focus:outline-none"
            >
              {!category && (
                <option value="" className="bg-popover">
                  Uncategorized
                </option>
              )}
              {EDITABLE_CATEGORIES.map((c) => (
                <option key={c} value={c} className="bg-popover">
                  {c}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={handleSave}
            className="w-full rounded-md bg-accent py-2.5 text-[13px] font-medium text-accent-foreground transition-opacity hover:opacity-90"
          >
            Save
          </button>

          <button
            type="button"
            disabled={tx.reported}
            onClick={onReport}
            className="text-[12px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            {tx.reported ? "Reported — thanks" : "Report a problem"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ExpensesApp() {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = useMemo(() => parseFiltersFromSearchParams(searchParams), [searchParams]);
  const setFilters = useCallback(
    (next: ExpensesFilterState) => {
      const qs = filtersToSearchParams(next).toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname],
  );

  const [summary, setSummary] = useState<ExpensesSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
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
  } = useTransactionsPage(filters, Boolean(user));
  const [recategorizing, setRecategorizing] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const editingTx = useMemo(
    () => transactions.find((t) => t.id === editingTxId) ?? null,
    [transactions, editingTxId],
  );

  const handleCategoryChange = useCallback(async (id: string, category: string) => {
    const previous = transactions.find((t) => t.id === id);
    setTransactions((prev) =>
      prev.map((t) => (t.id === id ? { ...t, category, category_manual: true } : t)),
    );
    try {
      await updateTransaction(id, { category });
    } catch {
      toast.error("Couldn't save category");
      if (previous) {
        setTransactions((prev) => prev.map((t) => (t.id === id ? previous : t)));
      }
    }
  }, [transactions]);

  const handleTitleChange = useCallback(async (id: string, title: string) => {
    const trimmed = title.trim();
    const previous = transactions.find((t) => t.id === id);
    if (!trimmed || !previous || trimmed === displayName(previous)) return;
    setTransactions((prev) =>
      prev.map((t) =>
        t.id === id ? { ...t, clean_merchant_name: trimmed, clean_merchant_name_manual: true } : t,
      ),
    );
    try {
      await updateTransaction(id, { title: trimmed });
    } catch {
      toast.error("Couldn't save title");
      setTransactions((prev) => prev.map((t) => (t.id === id ? previous : t)));
    }
  }, [transactions]);

  const handleReport = useCallback(async (id: string) => {
    setTransactions((prev) => prev.map((t) => (t.id === id ? { ...t, reported: true } : t)));
    try {
      await reportTransaction(id);
      toast.success("Reported — thanks");
    } catch {
      toast.error("Couldn't report this transaction");
      setTransactions((prev) => prev.map((t) => (t.id === id ? { ...t, reported: false } : t)));
    }
  }, []);

  const loadSummary = useCallback(async () => {
    if (!user) return;
    setSummaryLoading(true);
    try {
      setSummary(await getExpensesSummary());
    } catch {
      // No bank connected yet, or bank sync not configured.
    } finally {
      setSummaryLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  async function handleLoadMore() {
    try {
      await loadMore();
    } catch {
      toast.error("Couldn't load more transactions");
    }
  }

  async function handleRecategorize() {
    setRecategorizing(true);
    try {
      const { recategorized } = await recategorizeExpenses();
      toast.success(
        recategorized > 0
          ? `Re-categorized ${recategorized} transaction${recategorized === 1 ? "" : "s"}`
          : "Nothing to recategorize",
      );
      await Promise.all([loadSummary(), reloadTransactions()]);
    } catch {
      toast.error("Re-categorize failed");
    } finally {
      setRecategorizing(false);
    }
  }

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

  const breakdownData = useMemo(() => {
    if (!summary) return [];
    return summary.by_category
      .map((c) => ({
        category: c.category,
        key: categoryKey(c.category),
        amount: parseFloat(c.amount),
        fill: categoryColor(c.category),
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [summary]);

  const breakdownConfig: ChartConfig = useMemo(
    () =>
      Object.fromEntries(
        breakdownData.map((d) => [d.key, { label: d.category, color: d.fill }]),
      ),
    [breakdownData],
  );

  const trendData = useMemo(() => {
    if (!summary) return [];
    return summary.monthly_trend.map((point) => {
      const row: Record<string, number | string> = { month: monthLabel(point.month) };
      for (const c of point.by_category) {
        row[categoryKey(c.category)] = parseFloat(c.amount);
      }
      return row;
    });
  }, [summary]);

  const trendKeys = useMemo(() => {
    const keys = CATEGORY_ORDER.map(categoryKey);
    const hasUncategorized = summary?.monthly_trend.some((p) =>
      p.by_category.some((c) => categoryKey(c.category) === "uncategorized"),
    );
    return hasUncategorized ? [...keys, "uncategorized"] : keys;
  }, [summary]);

  const balanceData = useMemo(() => {
    if (!summary) return [];
    return summary.balance_history.map((p) => ({
      date: p.date,
      balance: parseFloat(p.balance),
      currency: summary.currency,
    }));
  }, [summary]);

  const spendDelta = useMemo(() => {
    if (!summary || summary.spend_change_percent === null) return undefined;
    const pct = summary.spend_change_percent;
    return {
      value: `${pct > 0 ? "+" : ""}${pct.toFixed(0)}% vs last month`,
      positive: pct <= 0,
    };
  }, [summary]);

  const safeToSpendDelta = useMemo(() => {
    if (!summary) return undefined;
    const value = parseFloat(summary.safe_to_spend);
    return value < 0
      ? { value: "Over budget", positive: false }
      : { value: "On track", positive: true };
  }, [summary]);

  const safeToSpendHint = useMemo(() => {
    if (!summary) return null;
    const months = summary.avg_window_months;
    const hasSavings = parseFloat(summary.savings_reserve) > 0;
    const savingsExplainer = hasSavings
      ? `Your savings goals (${summary.savings_reserve} ${summary.currency} reserved across all of them) are already subtracted below, so they're protected from this total. Manage individual goals in Settings.`
      : "No savings goals are set, so nothing is being set aside — add one in Settings to reserve part of this automatically.";
    return (
      <div className="flex flex-col gap-1.5">
        <p>
          Your current balance, minus what you typically spend in a month —
          averaged over your last {months} month{months === 1 ? "" : "s"}{" "}
          of data, not just this month, so it stays realistic whether
          it&apos;s the 1st or the 28th.
        </p>
        <div className="flex flex-col gap-0.5 border-t border-border pt-1.5">
          <span>Balance: {summary.current_balance} {summary.currency}</span>
          <span>
            − Avg monthly spend (last {months} month{months === 1 ? "" : "s"}):{" "}
            {summary.avg_monthly_spend} {summary.currency}
          </span>
          {hasSavings && (
            <span>
              − Savings goals: {summary.savings_reserve} {summary.currency}
            </span>
          )}
          <span className="font-medium">
            = Safe to spend: {summary.safe_to_spend} {summary.currency}
          </span>
        </div>
        <p className="border-t border-border pt-1.5 text-muted-foreground">
          {savingsExplainer}
        </p>
      </div>
    );
  }, [summary]);

  const balanceDelta = useMemo(() => {
    if (!summary) return undefined;
    const diff = parseFloat(summary.balance_change_this_month);
    if (Math.abs(diff) < 0.005) return { value: "No change this month", positive: true };
    return {
      value: `${summary.balance_change_this_month} ${summary.currency} this month`,
      positive: diff >= 0,
    };
  }, [summary]);

  // Gated on the summary's total, not the (now filtered) transactions
  // list - filtering the table to zero matches must not be mistaken for
  // "no bank connected" and hide the whole page; see the table's own
  // "no results for these filters" state below for that case.
  const hasData = (summary?.transaction_count ?? 0) > 0;
  const pageLoading = summaryLoading && summary === null;
  const showBalanceColumn = filters.sort === "date";
  const noFilterResults =
    !transactionsLoading && transactions.length === 0 && hasActiveFilters(filters);

  return (
    <main className="relative flex min-w-0 flex-1 flex-col overflow-auto bg-background">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
        <h1 className="text-[18px] font-medium tracking-tight text-foreground">
          Expenses
        </h1>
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
      </div>

      <div className="mx-auto w-full max-w-5xl flex-1 p-6">
        {pageLoading ? (
          <ExpensesSkeleton />
        ) : !hasData ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <Receipt className="size-8 text-faint" />
            <p className="text-[13px] text-muted-foreground">
              No expenses yet — connect a bank and sync in Settings first.
            </p>
          </div>
        ) : (
          <div className="animate-fade-in">
            <div className="grid grid-cols-3 gap-3">
              <StatTile
                label="Spent this month"
                value={summary ? `${summary.this_month_spend} ${summary.currency}` : "—"}
                delta={spendDelta}
              />
              <StatTile
                label="Safe to spend"
                value={summary ? `${summary.safe_to_spend} ${summary.currency}` : "—"}
                hint={safeToSpendHint}
                delta={safeToSpendDelta}
              />
              <StatTile
                label="Balance"
                value={summary ? `${summary.current_balance} ${summary.currency}` : "—"}
                delta={balanceDelta}
              />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
              <ChartCard title="By category this month">
                {breakdownData.length === 0 ? (
                  <p className="py-6 text-center text-[13px] text-muted-foreground">
                    {summary?.transaction_count === 0
                      ? `No transactions synced for ${new Date().toLocaleString(undefined, { month: "long" })} yet.`
                      : "Nothing categorized yet."}
                  </p>
                ) : (
                  <ChartContainer config={breakdownConfig} className="h-[180px] w-full">
                    <BarChart
                      data={breakdownData}
                      layout="vertical"
                      margin={{ left: 0, right: 12, top: 0, bottom: 0 }}
                    >
                      <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                      <XAxis type="number" hide />
                      <YAxis
                        type="category"
                        dataKey="category"
                        width={95}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 11 }}
                        tickFormatter={(value: string) => CATEGORY_SHORT_LABELS[value] ?? value}
                      />
                      <Bar dataKey="amount" radius={3} barSize={14} isAnimationActive={false}>
                        {breakdownData.map((entry) => (
                          <Cell key={entry.key} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ChartContainer>
                )}
              </ChartCard>

              <ChartCard
                title={`Last ${trendData.length} month${trendData.length === 1 ? "" : "s"}`}
              >
                <ChartContainer config={TREND_CHART_CONFIG} className="h-[180px] w-full">
                  <BarChart data={trendData} margin={{ left: 0, right: 0, top: 4, bottom: 0 }}>
                    <ChartTooltip content={<ChartTooltipContent className="min-w-56" />} />
                    <XAxis
                      dataKey="month"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11 }}
                    />
                    <YAxis hide />
                    {trendKeys.map((key, i) => (
                      <Bar
                        key={key}
                        dataKey={key}
                        stackId="expenses"
                        fill={`var(--color-${key})`}
                        stroke="var(--background)"
                        strokeWidth={2}
                        isAnimationActive={false}
                        radius={i === trendKeys.length - 1 ? [2, 2, 0, 0] : 0}
                      />
                    ))}
                  </BarChart>
                </ChartContainer>
              </ChartCard>
            </div>

            {balanceData.length > 1 && (
              <ChartCard title="Balance over time" className="mt-4">
                <ChartContainer
                  config={{ balance: { label: "Balance", color: CHART_BALANCE_COLOR } }}
                  className="h-[220px] w-full"
                >
                  <AreaChart data={balanceData} margin={{ left: 4, right: 12, top: 16, bottom: 0 }}>
                    <CartesianGrid vertical={false} className="stroke-border/40" />
                    <ChartTooltip
                      cursor={{ stroke: "var(--border)", strokeDasharray: "3 3" }}
                      content={<BalanceTooltip />}
                    />
                    <XAxis
                      dataKey="date"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11 }}
                      tickMargin={8}
                      minTickGap={48}
                      tickFormatter={dayLabel}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11 }}
                      tickMargin={8}
                      width={48}
                      domain={["dataMin - 200", "dataMax + 200"]}
                      tickFormatter={compactAmount}
                    />
                    {/* Flat fillOpacity, not a top-to-bottom gradient - a
                        gradient's stops scale to the whole path's bounding
                        box, and salary-deposit spikes make that box much
                        taller than the flatter day-to-day stretches, so a
                        gradient's fade compresses into just the tallest
                        spike and reads as invisible everywhere else. */}
                    <Area
                      dataKey="balance"
                      type="monotone"
                      stroke={CHART_BALANCE_COLOR}
                      strokeWidth={2}
                      fill={CHART_BALANCE_COLOR}
                      fillOpacity={0.15}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ChartContainer>
              </ChartCard>
            )}

            <Card className="mt-4">
              <CardHeader>
                <CardTitle>All transactions</CardTitle>
                <CardAction className="flex items-center gap-1">
                  <SortSelect
                    ariaLabel="Rows per page"
                    value={String(filters.limit)}
                    options={PAGE_SIZE_OPTIONS.map((n) => ({ key: String(n), label: `${n} / page` }))}
                    onChange={(v) => setFilters({ ...filters, limit: Number(v) as PageSize })}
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
                </CardAction>
              </CardHeader>
              <CardContent>
                <TransactionsFilterBar filters={filters} onChange={setFilters} />

                {noFilterResults ? (
                  <div className="flex flex-col items-center gap-2 py-12 text-center">
                    <p className="text-[13px] text-muted-foreground">
                      No transactions match these filters.
                    </p>
                    <button
                      type="button"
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
                      className="text-[12px] text-accent hover:underline"
                    >
                      Clear filters
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr>
                          <SortableHeader field="date" label="Date" filters={filters} onChange={setFilters} />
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
                              className="border-b border-border py-1.5 pl-3 text-right text-[11px] font-medium uppercase tracking-wide text-faint"
                              title="Balance after this transaction - only shown in date order, since it's a running total"
                            >
                              Balance
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {transactions.map((tx) => (
                          <tr key={tx.id} className="group last:[&_td]:border-b-0">
                            <td className="border-b border-border/50 py-1.5 pr-3 text-muted-foreground">
                              {tx.booking_date ?? "—"}
                            </td>
                            <td
                              className="border-b border-border/50 py-1.5 pr-3 text-foreground"
                              title={tx.clean_merchant_name_manual ? "Manually set" : undefined}
                            >
                              <span className="inline-flex w-full items-center gap-1.5">
                                <span className="truncate">{displayName(tx) || "—"}</span>
                                <Button
                                  variant="ghost"
                                  size="icon-xs"
                                  className="shrink-0 opacity-0 group-hover:opacity-100"
                                  aria-label="Edit transaction"
                                  onClick={() => setEditingTxId(tx.id)}
                                >
                                  <Pencil className="size-3" />
                                </Button>
                              </span>
                            </td>
                            <td
                              className="border-b border-border/50 py-1.5 pr-3"
                              title={tx.category_manual ? "Manually set" : undefined}
                            >
                              <span className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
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
                              className={`border-b border-border/50 py-1.5 text-right tabular-nums ${
                                tx.credit_debit === "DBIT"
                                  ? "text-foreground"
                                  : "text-type-consumable"
                              }`}
                            >
                              {tx.credit_debit === "DBIT" ? "-" : "+"}
                              {tx.amount} {tx.currency}
                            </td>
                            {showBalanceColumn && (
                              <td
                                className="border-b border-border/50 py-1.5 pl-3 text-right tabular-nums text-muted-foreground"
                                title="Balance after this transaction"
                              >
                                {tx.balance_after_amount != null
                                  ? `${tx.balance_after_amount} ${tx.balance_after_currency ?? ""}`
                                  : "—"}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {transactionsError && (
                  <div className="mt-3 flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[12px] text-destructive">
                    Couldn&apos;t load transactions.
                    <button type="button" onClick={reloadTransactions} className="underline">
                      Retry
                    </button>
                  </div>
                )}

                {nextCursor && !noFilterResults && (
                  <div className="mt-4 flex justify-end">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleLoadMore}
                      disabled={loadingMore}
                    >
                      {loadingMore && <Loader2 className="size-3.5 animate-spin" />}
                      Load more
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
      {editingTx && (
        <TransactionEditModal
          tx={editingTx}
          onClose={() => setEditingTxId(null)}
          onSaveTitle={(title) => handleTitleChange(editingTx.id, title)}
          onSaveCategory={(category) => handleCategoryChange(editingTx.id, category)}
          onReport={() => handleReport(editingTx.id)}
        />
      )}
    </main>
  );
}
