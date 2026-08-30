"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Bar, BarChart, Cell, XAxis, YAxis } from "recharts";
import { Loader2, RefreshCw, Receipt } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { ChartCard, StatTile } from "@/components/jinsei/items-insights";
import { useAuth } from "@/lib/auth-context";
import {
  downloadTransactions,
  getExpensesPage,
  getExpensesSummary,
  recategorizeExpenses,
  type ExpenseTransaction,
  type ExpensesSummary,
} from "@/lib/bank-api";

// Fixed 8-hue categorical order, matching the CSS custom properties in
// app/globals.css - keep this list and its order in sync with those.
// "Uncategorized" and "Transfer" deliberately have no slot (fold-in/
// excluded buckets, not real categories) and render muted instead.
const CATEGORY_ORDER = [
  "Groceries",
  "Dining",
  "Transport",
  "Shopping",
  "Bills & Subscriptions",
  "Income",
  "Health",
  "Entertainment",
] as const;

// Safe identifier keys for Recharts/CSS custom property use - ChartContainer
// generates `--color-${key}` directly from these, and "Bills & Subscriptions"
// isn't a legal CSS custom property name.
const CATEGORY_KEYS: Record<string, string> = {
  Groceries: "groceries",
  Dining: "dining",
  Transport: "transport",
  Shopping: "shopping",
  "Bills & Subscriptions": "bills",
  Income: "income",
  Health: "health",
  Entertainment: "entertainment",
};

const CATEGORY_COLORS: Record<string, string> = {
  groceries: "var(--expense-groceries)",
  dining: "var(--expense-dining)",
  transport: "var(--expense-transport)",
  shopping: "var(--expense-shopping)",
  bills: "var(--expense-bills)",
  income: "var(--expense-income)",
  health: "var(--expense-health)",
  entertainment: "var(--expense-entertainment)",
};

const UNCATEGORIZED_COLOR = "var(--muted-foreground)";

function categoryKey(category: string): string {
  return CATEGORY_KEYS[category] ?? "uncategorized";
}

function categoryColor(category: string): string {
  return CATEGORY_COLORS[categoryKey(category)] ?? UNCATEGORIZED_COLOR;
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

export function ExpensesApp() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<ExpensesSummary | null>(null);
  const [transactions, setTransactions] = useState<ExpenseTransaction[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [recategorizing, setRecategorizing] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [summaryRes, pageRes] = await Promise.all([
        getExpensesSummary(),
        getExpensesPage(),
      ]);
      setSummary(summaryRes);
      setTransactions(pageRes.transactions);
      setNextCursor(pageRes.next_cursor);
    } catch {
      // No bank connected yet, or bank sync not configured - leave the
      // page showing its empty state rather than erroring.
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleLoadMore() {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await getExpensesPage(nextCursor);
      setTransactions((prev) => [...prev, ...page.transactions]);
      setNextCursor(page.next_cursor);
    } catch {
      toast.error("Couldn't load more transactions");
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleRecategorize() {
    setRecategorizing(true);
    try {
      const { recategorized } = await recategorizeExpenses();
      toast.success(`Re-categorized ${recategorized} transaction${recategorized === 1 ? "" : "s"}`);
      await load();
    } catch {
      toast.error("Re-categorize failed");
    } finally {
      setRecategorizing(false);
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

  const hasData = transactions.length > 0 || (summary?.by_category.length ?? 0) > 0;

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
        {loading ? (
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            Loading…
          </div>
        ) : !hasData ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <Receipt className="size-8 text-faint" />
            <p className="text-[13px] text-muted-foreground">
              No expenses yet — connect a bank and sync in Settings first.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3">
              <StatTile
                label="Spent this month"
                value={summary ? `${summary.this_month_spend} ${summary.currency}` : "—"}
              />
              <StatTile
                label="Free money (approx.)"
                value={summary ? `${summary.free_money_approx} ${summary.currency}` : "—"}
              />
              <StatTile
                label="Transactions this month"
                value={summary ? String(summary.transaction_count) : "—"}
              />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
              <ChartCard title="By category this month">
                {breakdownData.length === 0 ? (
                  <p className="py-6 text-center text-[13px] text-muted-foreground">
                    Nothing categorized yet.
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
                        width={110}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 11 }}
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

              <ChartCard title="Last 6 months">
                <ChartContainer config={TREND_CHART_CONFIG} className="h-[180px] w-full">
                  <BarChart data={trendData} margin={{ left: 0, right: 0, top: 4, bottom: 0 }}>
                    <ChartTooltip content={<ChartTooltipContent />} />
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

            <Card className="mt-4">
              <CardHeader>
                <CardTitle>All transactions</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <tbody>
                      {transactions.map((tx) => (
                        <tr key={tx.id} className="border-b border-border/50 last:border-0">
                          <td className="py-1.5 pr-3 text-muted-foreground">
                            {tx.booking_date ?? "—"}
                          </td>
                          <td className="py-1.5 pr-3 text-foreground">
                            {tx.clean_merchant_name || tx.counterparty_name || tx.description || "—"}
                          </td>
                          <td className="py-1.5 pr-3">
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
                            className={`py-1.5 text-right tabular-nums ${
                              tx.credit_debit === "DBIT"
                                ? "text-foreground"
                                : "text-type-consumable"
                            }`}
                          >
                            {tx.credit_debit === "DBIT" ? "-" : "+"}
                            {tx.amount} {tx.currency}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 flex items-center justify-between">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => downloadTransactions(transactions)}
                  >
                    Download loaded
                  </Button>
                  {nextCursor && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleLoadMore}
                      disabled={loadingMore}
                    >
                      {loadingMore && <Loader2 className="size-3.5 animate-spin" />}
                      Load more
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </main>
  );
}
