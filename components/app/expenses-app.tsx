"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  XAxis,
  YAxis,
} from "recharts";
import Link from "next/link";
import { Loader2, RefreshCw, Receipt, Pencil, Download, X, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose, DialogBody } from "@/components/ui/dialog";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription, EmptyContent } from "@/components/ui/empty";
import { ChartCard, StatTile } from "@/components/app/items-insights";
import { GoalsWidget } from "@/components/app/goals-widget";
import { BalanceAllocation } from "@/components/app/balance-allocation";
import { SortSelect } from "@/components/app/item-list";
import { Field } from "@/components/app/item-form-field";
import { formatPrice } from "@/lib/domain";
import { DotMatrixLoader } from "@/components/ui/dot-matrix-loader";
import { SortableHeader } from "@/components/app/sortable-header";
import { TransactionsFilterBar } from "@/components/app/transactions-filter-bar";
import { useTransactionsPage } from "@/components/app/use-transactions-page";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { cn } from "@/lib/utils";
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
// app/globals.css's --chart-balance. Apple's systemGreen (dark).
const CHART_BALANCE_COLOR = "#30d158";

// Window picker for the "Balance over time" chart - a Select (see
// SortSelect below), not a Brush drag-to-zoom control, which doesn't
// suit touch. "all" has no day count since it means "don't filter".
type BalanceWindow = "7d" | "30d" | "90d" | "180d" | "365d" | "all";

const BALANCE_WINDOW_OPTIONS: { key: BalanceWindow; label: string }[] = [
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "90d", label: "Last 3 months" },
  { key: "180d", label: "Last 6 months" },
  { key: "365d", label: "Last year" },
  { key: "all", label: "All time" },
];

const BALANCE_WINDOW_DAYS: Record<Exclude<BalanceWindow, "all">, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "180d": 180,
  "365d": 365,
};

// Only "Bills & Subscriptions" doesn't fit the "By category" bar chart's
// YAxis at a reasonable width - shortened just for that tick label, full
// name stays in the tooltip.
const CATEGORY_SHORT_LABELS: Record<string, string> = {
  "Bills & Subscriptions": "Bills & Subs",
};

// The name as actually shown in the table (cleaned up for display) - used
// as the edit input's starting value too, so editing starts from what the
// user sees rather than the raw, un-stripped counterparty text. A
// transaction tracked as an item (see tracked_item_id/tracked_item_name,
// server/expenses/expenses.go's tracked_items join) shows the item's name
// first - that's the name the user actually curated, and it's what
// UpdateTransaction treats as canonical for a linked transaction.
function displayName(
  tx: Pick<
    ExpenseTransaction,
    | "clean_merchant_name"
    | "counterparty_name"
    | "description"
    | "tracked_item_name"
  >,
): string {
  return (
    tx.tracked_item_name ||
    tx.clean_merchant_name ||
    tx.counterparty_name ||
    tx.description ||
    ""
  );
}

// Raw bank text falling through to counterparty_name/description (no
// clean_merchant_name resolved) can run to 100+ characters - a single
// column can't be sized for that, so cap what's rendered and keep the
// full string in the title tooltip.
const MAX_DISPLAY_NAME_LENGTH = 60;

function truncateDisplayName(name: string): string {
  if (name.length <= MAX_DISPLAY_NAME_LENGTH) return name;
  return `${name.slice(0, MAX_DISPLAY_NAME_LENGTH - 1).trimEnd()}…`;
}

const TREND_CHART_CONFIG: ChartConfig = {
  ...Object.fromEntries(
    CATEGORY_ORDER.map((category) => [
      categoryKey(category),
      { label: category, color: categoryColor(category) },
    ]),
  ),
  // "uncategorized" is labeled "Uncategorized" here, not "Other" - the
  // category literally named "Other" (see lib/expense-categories.ts) needs
  // its own distinct legend label, or the two would be indistinguishable
  // in the chart tooltip/legend.
  uncategorized: { label: "Uncategorized", color: UNCATEGORIZED_COLOR },
  other: { label: "Other", color: UNCATEGORIZED_COLOR },
};

function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1, 1).toLocaleDateString(undefined, {
    month: "short",
  });
}

function dayLabel(date: string): string {
  const [year, m, d] = date.split("-").map(Number);
  return new Date(year, m - 1, d).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

// Compact axis ticks ("11k" instead of "10942.23") - Intl's "compact"
// notation handles the rounding/suffix, we just strip the currency bits.
function compactAmount(value: number): string {
  return new Intl.NumberFormat(undefined, {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

// Only one of the three expenses charts should show its tooltip at a time -
// on mobile, tapping a bar leaves that chart's Recharts-internal `active`
// state true indefinitely (there's no "tap elsewhere to dismiss" the way
// hover has a natural mouseleave), so tapping a second chart previously left
// both tooltips visible at once. Each chart's tooltip content reports here
// when it becomes active and checks before rendering, rather than trusting
// its own `active` prop alone.
type ChartId = "category" | "trend" | "balance";

function useTooltipActivation(
  chartId: ChartId,
  active: boolean | undefined,
  activeChartId: ChartId | null,
  onActivate: (id: ChartId | null) => void,
) {
  useEffect(() => {
    if (active) {
      if (activeChartId !== chartId) onActivate(chartId);
    } else if (activeChartId === chartId) {
      onActivate(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, chartId]);
}

function BalanceTooltip({
  active,
  payload,
  chartId,
  activeChartId,
  onActivate,
}: {
  active?: boolean;
  payload?: { payload: { date: string; balance: number; currency: string } }[];
  chartId: ChartId;
  activeChartId: ChartId | null;
  onActivate: (id: ChartId | null) => void;
}) {
  useTooltipActivation(chartId, active, activeChartId, onActivate);
  if (!active || !payload?.length || activeChartId !== chartId) return null;
  const point = payload[0].payload;
  return (
    <div className="min-w-36 overflow-hidden rounded-lg border border-border/50 bg-background text-xs shadow-xl">
      <div className="border-b border-border/50 px-2.5 py-1.5 font-medium text-foreground">
        {dayLabel(point.date)}
      </div>
      <div className="flex items-center justify-between gap-3 px-2.5 py-1.5">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <span
            className="size-2 shrink-0 rounded-xs"
            style={{ backgroundColor: CHART_BALANCE_COLOR }}
          />
          Balance
        </span>
        <span className="font-mono font-medium tabular-nums text-foreground">
          {formatPrice(point.balance, point.currency)}
        </span>
      </div>
    </div>
  );
}

// "By category this month" - just a color swatch (matching the bar's own
// fill) and the amount, no "Amount" label: the category name is already the
// bar's own YAxis tick, and hideLabel on the old generic tooltip already
// dropped it, so this just replaces the leftover placeholder label.
function CategoryTooltip({
  active,
  payload,
  currency,
  chartId,
  activeChartId,
  onActivate,
}: {
  active?: boolean;
  payload?: { payload: { category: string; amount: number; fill: string } }[];
  currency?: string;
  chartId: ChartId;
  activeChartId: ChartId | null;
  onActivate: (id: ChartId | null) => void;
}) {
  useTooltipActivation(chartId, active, activeChartId, onActivate);
  if (!active || !payload?.length || activeChartId !== chartId) return null;
  const point = payload[0].payload;
  return (
    <div className="overflow-hidden rounded-lg border border-border/50 bg-background text-xs shadow-xl">
      <div className="flex items-center gap-1.5 px-2.5 py-1.5">
        <span
          className="size-2 shrink-0 rounded-xs"
          style={{ backgroundColor: point.fill }}
        />
        <span className="font-mono font-medium tabular-nums text-foreground">
          {formatPrice(point.amount, currency)}
        </span>
      </div>
    </div>
  );
}

// "Last N months" - every month lists the same full category set in the
// same order (sorted by that month's amount, descending), zero-filled for
// a category with no spend that month, instead of only listing whichever
// categories happened to have a row - a month missing a category it had
// spend in every other month read as a data bug, not "zero this month".
function TrendTooltip({
  active,
  payload,
  trendKeys,
  config,
  currency,
  chartId,
  activeChartId,
  onActivate,
}: {
  active?: boolean;
  payload?: { payload: Record<string, number | string> }[];
  trendKeys: string[];
  config: ChartConfig;
  currency?: string;
  chartId: ChartId;
  activeChartId: ChartId | null;
  onActivate: (id: ChartId | null) => void;
}) {
  useTooltipActivation(chartId, active, activeChartId, onActivate);
  if (!active || !payload?.length || activeChartId !== chartId) return null;
  const row = payload[0].payload;
  const entries = trendKeys
    .map((key) => ({
      key,
      label: config[key]?.label ?? key,
      color: config[key]?.color,
      amount: typeof row[key] === "number" ? row[key] : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  return (
    <div className="min-w-48 overflow-hidden rounded-lg border border-border/50 bg-background text-xs shadow-xl">
      <div className="border-b border-border/50 px-2.5 py-1.5 font-medium text-foreground">
        {row.month}
      </div>
      <div className="flex flex-col gap-1 px-2.5 py-1.5">
        {entries.map((entry) => (
          <div key={entry.key} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span
                className="size-2 shrink-0 rounded-xs"
                style={{ backgroundColor: entry.color }}
              />
              {entry.label}
            </span>
            <span className="font-mono font-medium tabular-nums text-foreground">
              {formatPrice(entry.amount, currency)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// A layout-mirroring skeleton reads as "loaded" the instant it appears,
// then the real content swap (different DOM, different measured chart
// widths) still reads as a jarring re-render on top of it - two visual
// events instead of one. Same spinner-then-fade-in this app already uses
// for the item detail page/sheet (see app/(app)/items/[id]/page.tsx)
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

// Built on the shared Dialog primitive (components/ui/dialog.tsx), matching
// add-item-modal.tsx's pattern - this used to hand-roll its own fixed-overlay
// markup, which duplicated that chrome without base-ui's focus trap,
// Escape-to-close, or exit transition. Edits are still saved per-field
// (title, category) exactly like the inline editors this replaced, just
// launched from one button instead of two.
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
  const trackedByItem = Boolean(tx.tracked_item_id);

  function handleSave() {
    if (!trackedByItem) {
      const trimmed = title.trim();
      if (trimmed && trimmed !== displayName(tx)) {
        onSaveTitle(trimmed);
      }
    }
    if (category && category !== tx.category) {
      onSaveCategory(category);
    }
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Edit transaction</DialogTitle>
          <DialogClose>
            <X className="h-4 w-4" />
          </DialogClose>
        </DialogHeader>

        <DialogBody>
          {trackedByItem ? (
            // State (this title comes from a linked item) and action (go
            // rename it) as separate, clearly-scoped elements - matching
            // add-item-modal.tsx's "Linked to X ... Change" card - rather
            // than one run-on sentence with the link buried mid-clause.
            <div className="flex items-center gap-2 rounded-md border border-border bg-card/40 px-3 py-2.5">
              <Link2 className="size-3.5 shrink-0 text-faint" />
              <div className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">
                Linked to &ldquo;{tx.tracked_item_name}&rdquo;
              </div>
              <Link
                href={`/items/${tx.tracked_item_id}`}
                className="shrink-0 text-[12px] text-accent hover:underline"
              >
                Edit item
              </Link>
            </div>
          ) : (
            <Field label="Title">
              <input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={120}
                className="w-full rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground focus:border-accent focus:outline-none"
              />
            </Field>
          )}

          <Field label="Category">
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
          </Field>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-md border border-border py-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-raised"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex-2 rounded-md bg-accent py-2.5 text-[13px] font-medium text-accent-foreground shadow-sm transition-all hover:opacity-90 active:scale-[0.98]"
            >
              Save
            </button>
          </div>

          <button
            type="button"
            disabled={tx.reported}
            onClick={onReport}
            className="text-[12px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            {tx.reported ? "Reported — thanks" : "Report a problem"}
          </button>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

export function ExpensesApp() {
  const { user } = useAuth();
  const { goals, openAddGoal, openGoalDetail } = useAppState();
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

  const [summary, setSummary] = useState<ExpensesSummary | null>(null);
  // Starts true (not false) - loadSummary early-returns without touching
  // this while auth is still resolving (no user yet), and this state
  // starts before that effect has even run once. Defaulting to false left
  // a real window - before hydration's first effect, and for however long
  // auth takes to resolve - where pageLoading (below) read false with
  // summary still null, so the page showed "No expenses yet" before the
  // spinner had a chance to appear, then the spinner, then real content.
  const [summaryLoading, setSummaryLoading] = useState(true);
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

  // A transaction clustered into a payment_series is edited at the series
  // level server-side (UpdateTransaction cascades to every other
  // transaction in the cluster, see server/expenses/expenses.go) - so the
  // optimistic update here has to match every currently-loaded row sharing
  // that series_id too, not just the one the user clicked, or siblings go
  // stale until the next reload.
  function matchesEdited(t: ExpenseTransaction, edited: ExpenseTransaction) {
    return t.id === edited.id || (!!t.series_id && t.series_id === edited.series_id);
  }

  const handleCategoryChange = useCallback(
    async (id: string, category: string) => {
      const edited = transactions.find((t) => t.id === id);
      if (!edited) return;
      const previous = transactions;
      setTransactions((prev) =>
        prev.map((t) =>
          matchesEdited(t, edited) ? { ...t, category, category_manual: true } : t,
        ),
      );
      try {
        await updateTransaction(id, { category });
      } catch {
        toast.error("Couldn't save category");
        setTransactions(previous);
      }
    },
    [transactions],
  );

  const handleTitleChange = useCallback(
    async (id: string, title: string) => {
      const trimmed = title.trim();
      const edited = transactions.find((t) => t.id === id);
      if (!trimmed || !edited || trimmed === displayName(edited)) return;
      const previous = transactions;
      setTransactions((prev) =>
        prev.map((t) =>
          matchesEdited(t, edited)
            ? {
                ...t,
                clean_merchant_name: trimmed,
                clean_merchant_name_manual: true,
              }
            : t,
        ),
      );
      try {
        await updateTransaction(id, { title: trimmed });
      } catch {
        toast.error("Couldn't save title");
        setTransactions(previous);
      }
    },
    [transactions],
  );

  const handleReport = useCallback(async (id: string) => {
    setTransactions((prev) =>
      prev.map((t) => (t.id === id ? { ...t, reported: true } : t)),
    );
    try {
      await reportTransaction(id);
      toast.success("Reported — thanks");
    } catch {
      toast.error("Couldn't report this transaction");
      setTransactions((prev) =>
        prev.map((t) => (t.id === id ? { ...t, reported: false } : t)),
      );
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
      const row: Record<string, number | string> = {
        month: monthLabel(point.month),
      };
      for (const c of point.by_category) {
        row[categoryKey(c.category)] = parseFloat(c.amount);
      }
      return row;
    });
  }, [summary]);

  const trendKeys = useMemo(() => {
    const keys = CATEGORY_ORDER.map(categoryKey);
    const presentKey = (key: string) =>
      summary?.monthly_trend.some((p) =>
        p.by_category.some((c) => categoryKey(c.category) === key),
      );
    if (presentKey("other")) keys.push("other");
    if (presentKey("uncategorized")) keys.push("uncategorized");
    return keys;
  }, [summary]);

  const balanceData = useMemo(() => {
    if (!summary) return [];
    return summary.balance_history.map((p) => ({
      date: p.date,
      balance: parseFloat(p.balance),
      currency: summary.currency,
    }));
  }, [summary]);

  // A picker (not a drag-to-zoom Brush) for how much history the chart
  // shows - full history in one static line is unreadable once it spans
  // more than a few months (the account's actual balance moves are tiny
  // next to salary-deposit spikes from a year back), and a Brush's tiny
  // drag handles are a poor fit for touch. Defaults to 30 days: short
  // enough that the chart isn't crushed on a phone-width card, same
  // problem a longer default window ran into here before.
  const [balanceWindow, setBalanceWindow] = useState<BalanceWindow>("30d");
  const [activeChartId, setActiveChartId] = useState<ChartId | null>(null);
  const filteredBalanceData = useMemo(() => {
    if (balanceWindow === "all" || balanceData.length === 0) return balanceData;
    const days = BALANCE_WINDOW_DAYS[balanceWindow];
    const cutoff = new Date(balanceData[balanceData.length - 1].date);
    cutoff.setDate(cutoff.getDate() - days);
    const found = balanceData.findIndex((p) => new Date(p.date) >= cutoff);
    return found === -1 ? balanceData : balanceData.slice(found);
  }, [balanceData, balanceWindow]);

  const spendDelta = useMemo(() => {
    if (!summary || summary.spend_change_percent === null) return undefined;
    const pct = summary.spend_change_percent;
    return {
      value: `${pct > 0 ? "+" : ""}${pct.toFixed(0)}% vs last month`,
      positive: pct <= 0,
    };
  }, [summary]);

  const spentThisMonthHint = useMemo(() => {
    if (!summary) return null;
    return (
      <p>
        Total spend so far this month, excluding only transfers between your
        own accounts. The % change compares against the same number of days
        last month, not the full month, so it&apos;s a fair comparison even
        early on.
      </p>
    );
  }, [summary]);

  const balanceHint = useMemo(() => {
    if (!summary) return null;
    return (
      <p>
        Combined balance across your connected accounts, as of each
        account&apos;s last sync.
      </p>
    );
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
    const days = summary.days_remaining;
    const hasGoals = parseFloat(summary.goals_reserve) > 0;
    const intro = `Balance minus what's still expected before month-end: daily spending paced for the ${days} day${days === 1 ? "" : "s"} left, plus any recurring bill (loans, subscriptions) that hasn't landed yet this cycle, based on your last ${months} month${months === 1 ? "" : "s"}. A bill already paid this month isn't counted again — your balance already reflects it.`;
    return (
      <div className="flex flex-col gap-1.5">
        <p>{intro}</p>
        <div className="flex flex-col gap-0.5 border-t border-border pt-1.5">
          <span>
            Balance: {formatPrice(parseFloat(summary.current_balance), summary.currency)}
          </span>
          <span>
            − Expected remaining spend:{" "}
            {formatPrice(parseFloat(summary.expected_remaining_spend), summary.currency)}
          </span>
          {hasGoals && (
            <span>
              − Goals: {formatPrice(parseFloat(summary.goals_reserve), summary.currency)}
            </span>
          )}
          <span className="font-medium">
            = Safe to spend: {formatPrice(parseFloat(summary.safe_to_spend), summary.currency)}
          </span>
        </div>
        <p className="border-t border-border pt-1.5 text-muted-foreground">
          {hasGoals
            ? "Money set aside for your goals is already subtracted below, so it's protected."
            : "No goals set - anything you're saving toward (a phone, a trip, a car) can reserve part of this automatically."}
        </p>
      </div>
    );
  }, [summary]);

  // Gated on the summary's total, not the (now filtered) transactions
  // list - filtering the table to zero matches must not be mistaken for
  // "no bank connected" and hide the whole page; see the table's own
  // "no results for these filters" state below for that case.
  const hasData = (summary?.transaction_count ?? 0) > 0;
  const pageLoading = summaryLoading && summary === null;
  const showBalanceColumn = filters.sort === "date";
  const noFilterResults =
    !transactionsLoading &&
    transactions.length === 0 &&
    hasActiveFilters(filters);

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      {/* shrink-0 + its own translucent material, pinned above the
          independently-scrolling content below - was previously scrolling
          away with the page (overflow-auto lived on <main> itself, not a
          nested wrapper), the one page in the app that didn't follow
          home-view.tsx/items-view.tsx's sticky-header shape. */}
      <div className="flex shrink-0 items-center justify-between border-b border-border bg-surface/80 px-6 py-4 backdrop-blur-xl">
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

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl p-6">
        {pageLoading ? (
          <ExpensesSpinner />
        ) : !hasData ? (
          <Empty className="py-16">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Receipt />
              </EmptyMedia>
              <EmptyTitle>No expenses yet</EmptyTitle>
              <EmptyDescription>
                Connect a bank and sync to see your spending here.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm" nativeButton={false} render={<Link href="/settings" />}>
                Go to Settings
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <div className="animate-fade-in">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <StatTile
                label="Spent this month"
                value={
                  summary
                    ? formatPrice(parseFloat(summary.this_month_spend), summary.currency)
                    : "—"
                }
                hint={spentThisMonthHint}
                delta={spendDelta}
              />
              <StatTile
                label="Safe to spend"
                value={
                  summary
                    ? formatPrice(parseFloat(summary.safe_to_spend), summary.currency)
                    : "—"
                }
                hint={safeToSpendHint}
                delta={safeToSpendDelta}
              />
              <StatTile
                label="Balance"
                value={
                  summary
                    ? formatPrice(parseFloat(summary.current_balance), summary.currency)
                    : "—"
                }
                hint={balanceHint}
              >
                {summary && (
                  <BalanceAllocation
                    balance={parseFloat(summary.current_balance)}
                    goals={parseFloat(summary.goals_reserve)}
                    upcoming={parseFloat(summary.expected_remaining_spend)}
                    currency={summary.currency}
                  />
                )}
              </StatTile>
            </div>

            <div className="mt-3">
              <GoalsWidget
                goals={goals}
                currency={summary?.currency || user?.currency || "USD"}
                onOpen={openGoalDetail}
                onNew={openAddGoal}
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
                  // A fixed 180px forced Recharts to auto-hide every other
                  // category's YAxis tick once there were enough rows to
                  // overlap at that height (its default overlap-avoidance
                  // on a category axis) - bars for every category still
                  // rendered, just half the labels vanished. Height now
                  // scales with the actual row count instead.
                  <ChartContainer
                    config={breakdownConfig}
                    className="w-full"
                    style={{ height: Math.max(180, breakdownData.length * 26) }}
                  >
                    <BarChart
                      data={breakdownData}
                      layout="vertical"
                      margin={{ left: 0, right: 12, top: 0, bottom: 0 }}
                      accessibilityLayer={false}
                    >
                      <ChartTooltip
                        content={
                          <CategoryTooltip
                            currency={summary?.currency}
                            chartId="category"
                            activeChartId={activeChartId}
                            onActivate={setActiveChartId}
                          />
                        }
                      />
                      <XAxis type="number" hide />
                      <YAxis
                        type="category"
                        dataKey="category"
                        width={95}
                        tickLine={false}
                        axisLine={false}
                        interval={0}
                        tick={{ fontSize: 11 }}
                        tickFormatter={(value: string) =>
                          CATEGORY_SHORT_LABELS[value] ?? value
                        }
                      />
                      <Bar
                        dataKey="amount"
                        radius={4}
                        barSize={14}
                        isAnimationActive={false}
                      >
                        {breakdownData.map((entry) => (
                          <Cell key={entry.category} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ChartContainer>
                )}
              </ChartCard>

              <ChartCard
                title={`Last ${trendData.length} month${trendData.length === 1 ? "" : "s"}`}
              >
                <ChartContainer config={TREND_CHART_CONFIG} className="w-full">
                  <BarChart
                    data={trendData}
                    margin={{ left: 0, right: 0, top: 4, bottom: 0 }}
                    accessibilityLayer={false}
                  >
                    <CartesianGrid vertical={false} className="stroke-border/40" />
                    <ChartTooltip
                      content={
                        <TrendTooltip
                          trendKeys={trendKeys}
                          config={TREND_CHART_CONFIG}
                          currency={summary?.currency}
                          chartId="trend"
                          activeChartId={activeChartId}
                          onActivate={setActiveChartId}
                        />
                      }
                    />
                    <XAxis
                      dataKey="month"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11 }}
                    />
                    {/* domain forces the scale to start at 0 - Recharts'
                        default 'auto' domain doesn't guarantee a zero floor
                        for a bar chart, so without this the bars floated
                        mid-height instead of sitting on a baseline. A light
                        reference axis (Tremor's charts always show one)
                        replaces the fully-hidden one so the bar heights
                        mean something at a glance instead of only on hover. */}
                    <YAxis
                      width={36}
                      domain={[0, "auto"]}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11 }}
                      tickFormatter={compactAmount}
                    />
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
              <ChartCard
                title="Balance over time"
                className="mt-4"
                action={
                  <SortSelect
                    ariaLabel="Time range"
                    value={balanceWindow}
                    options={BALANCE_WINDOW_OPTIONS}
                    onChange={setBalanceWindow}
                  />
                }
              >
                <ChartContainer
                  config={{
                    balance: { label: "Balance", color: CHART_BALANCE_COLOR },
                  }}
                  className="h-64 w-full"
                >
                  <AreaChart
                    data={filteredBalanceData}
                    margin={{ left: 4, right: 12, top: 16, bottom: 0 }}
                    accessibilityLayer={false}
                  >
                    <CartesianGrid
                      vertical={false}
                      className="stroke-border/40"
                    />
                    <ChartTooltip
                      cursor={{
                        stroke: "var(--border)",
                        strokeDasharray: "3 3",
                      }}
                      content={
                        <BalanceTooltip
                          chartId="balance"
                          activeChartId={activeChartId}
                          onActivate={setActiveChartId}
                        />
                      }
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
                      activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--background)" }}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ChartContainer>
              </ChartCard>
            )}

            <Card className="mt-4">
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[10px] font-medium uppercase tracking-widest text-faint">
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
                filters={filters}
                onChange={setFilters}
              />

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
                ) : isDesktop === false ? (
                  // Stacked rows, not a scrolling table - a multi-column
                  // table has no honest phone-width equivalent (iOS itself
                  // never uses one; Wallet/Mail-style two-line rows are
                  // the native pattern). The whole row is the tap target
                  // (opens the same edit modal the desktop table's
                  // hover-only pencil button does), since a touch device
                  // never has a hover state to reveal it in.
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
                              <span className="min-w-0 flex-1 truncate text-[14px] text-foreground">
                                {truncateDisplayName(displayName(tx)) || "—"}
                              </span>
                            </span>
                            <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-muted-foreground">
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
                              "shrink-0 text-[14px] tabular-nums",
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
                    <table className="w-full text-[13px]">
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
                              className="whitespace-nowrap border-b border-border py-1.5 pl-3 text-right text-[11px] font-medium uppercase tracking-wide text-faint"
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
                            className="group last:[&_td]:border-b-0"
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
                                <span
                                  className="min-w-0 flex-1 truncate"
                                  title={displayName(tx) || undefined}
                                >
                                  {truncateDisplayName(displayName(tx)) || "—"}
                                </span>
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
                              className="whitespace-nowrap border-b border-border/50 py-1.5 pr-3"
                              title={
                                tx.category_manual ? "Manually set" : undefined
                              }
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
                                      tx.balance_after_currency ?? summary?.currency,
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

                {transactionsError && (
                  <div className="mt-3 flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-[12px] text-destructive">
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
          </div>
        )}
        </div>
      </div>
      {editingTx && (
        <TransactionEditModal
          tx={editingTx}
          onClose={() => setEditingTxId(null)}
          onSaveTitle={(title) => handleTitleChange(editingTx.id, title)}
          onSaveCategory={(category) =>
            handleCategoryChange(editingTx.id, category)
          }
          onReport={() => handleReport(editingTx.id)}
        />
      )}
    </main>
  );
}
