"use client";

import { PageHeader } from "./page-header";
import { useNavTrailing } from "./nav/nav-frame";
import { AnimatedNumber } from "./animated-number";
import { RibbonBackdrop } from "./ribbon-backdrop";
import { cn } from "@/lib/utils";
import { GLASS } from "./glass";
import { useMemo } from "react";
import { Clock, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  type Item,
  type MonthlySpend,
  primaryMonthly,
  monthlyEquivalent,
  dueWithinDays,
  formatPrice,
  monthlySpendByType,
  upcoming,
} from "@/lib/domain";
import { useAuth, usePrimaryCurrency } from "@/lib/auth-context";
import { pickGreeting } from "@/lib/greeting";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ItemRow } from "./item-list";
import { WishlistWidget } from "./wishlist/wishlist-widget";
import { NoBankEmpty } from "./no-bank-empty";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { useAppState } from "@/lib/app-state";
import { useExpensesView } from "@/lib/use-expenses-view";
import { BalanceCard } from "./balance-card";

interface HomeStats {
  monthlySpend: number;
  monthlyByType: MonthlySpend[];
  dueThisWeek: number;
  dueSoon: Item[];
}

function useHomeStats(items: Item[], currency: string): HomeStats {
  return useMemo(
    () => ({
      monthlySpend: items.reduce((sum, i) => sum + primaryMonthly(i), 0),
      monthlyByType: monthlySpendByType(items, 6),
      dueThisWeek: dueWithinDays(items, 7),
      dueSoon: upcoming(items, 8),
    }),
    [items, currency],
  );
}

const spendChartConfig: ChartConfig = {
  total: { label: "Total spend", color: "var(--accent)" },
};

function MonthlySpendChart({ data, currency }: { data: MonthlySpend[]; currency: string }) {
  const chartData = data.map((m) => ({ label: m.label, total: m.total }));

  return (
    <ChartContainer config={spendChartConfig} className="aspect-auto h-[180px] w-full">
      <LineChart
        data={chartData}
        margin={{ left: 16, right: 16, top: 8, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
        <YAxis hide domain={["dataMin - 60", "dataMax + 60"]} />
        <ChartTooltip content={<ChartTooltipContent indicator="line" valueFormatter={(v) => formatPrice(v, currency)} />} />
        <Line
          dataKey="total"
          type="monotone"
          stroke="var(--color-total)"
          strokeWidth={2}
          dot={{ r: 3, fill: "var(--color-total)", strokeWidth: 0 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartContainer>
  );
}

// The one hero number for this page - pulled out of the old cram-everything-
// into-one-row header bar into its own minimal widget, first thing on the
// page, matching an iOS Home Screen widget's "one big number" shape rather
// than Expenses' smaller StatTile (that page has three co-equal stats;
// this page has one that matters most).
// approx: the total adds up items in other currencies, converted.
function MonthlySpendWidget({ value, currency, count, approx }: { value: number; currency: string; count: number; approx: boolean }) {
  return (
    <Card className={GLASS}>
      <CardContent className="flex flex-col gap-1">
        <span className="text-caption2 font-medium uppercase tracking-widest text-faint">
          Tracked monthly
        </span>
        <span className="text-title1 font-semibold leading-none tabular-nums text-foreground">
          {approx && <span className="text-muted-foreground">≈ </span>}
          <AnimatedNumber value={value} currency={currency} />
        </span>
        <span className="mt-1 text-caption text-muted-foreground">
          Recurring cost across {count} tracked {count === 1 ? "item" : "items"}
        </span>
      </CardContent>
    </Card>
  );
}

// Stands in for the tracked-cost, due-soon and trend widgets, which only
// show zeros until something is tracked.
function NothingTracked() {
  const { setAddOpen } = useAppState();
  return (
    <Card className={GLASS}>
      <CardContent className="flex flex-col items-start gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-caption2 font-medium uppercase tracking-widest text-faint">Tracked monthly</span>
          <p className="text-footnote text-muted-foreground">
            Add the payments that repeat, like rent, bills or subscriptions, and Home shows what&apos;s due soon and
            what they cost you a month.
          </p>
        </div>
        <Button size="sm" onClick={() => setAddOpen(true)}>
          <Plus />
          Track a payment
        </Button>
      </CardContent>
    </Card>
  );
}

function DueThisWeek({ count }: { count: number }) {
  return (
    <span className="flex shrink-0 items-center gap-1 rounded-full bg-accent/10 px-2.5 py-1 text-caption2 font-medium text-accent">
      <Clock className="h-3 w-3" />
      {count} due this week
    </span>
  );
}

function DueList({
  items,
  detail,
  selectedId,
}: {
  items: Item[];
  detail?: React.ReactNode;
  selectedId?: string | null;
}) {
  return (
    <Card className={cn("py-0", GLASS)}>
      <div className="flex min-h-11 items-center justify-between gap-3 border-b border-border px-4 py-2">
        <h2 className="text-caption2 font-medium uppercase tracking-widest text-faint">Due soon</h2>
        {detail}
      </div>
      {items.length === 0 ? (
        <Empty className="py-6">
          <EmptyDescription>Nothing due soon</EmptyDescription>
        </Empty>
      ) : (
        <ul>
          {items.map((item) => (
            <ItemRow key={item.id} item={item} selected={item.id === selectedId} />
          ))}
        </ul>
      )}
    </Card>
  );
}

// The financial pulse: a plain page-title header (like every other page),
// then the number that matters most as its own widget, what's due, and
// the spend trend below it. Pure inventory browsing lives on Items instead
// (see items-view.tsx).
export function HomeView({
  items,
  loading,
  selectedId,
}: {
  items: Item[];
  loading: boolean;
  selectedId?: string | null;
}) {
  const { user } = useAuth();
  const currency = usePrimaryCurrency();
  const stats = useHomeStats(items, currency);
  const headerTaken = useNavTrailing() !== null;
  const dueThisWeek = items.length > 0 && <DueThisWeek count={stats.dueThisWeek} />;
  const { bankState, accounts } = useAppState();
  const hasAccounts = bankState === "connected" || accounts.length > 0;
  // Picked once per mount (not on every render, or the text would jump
  // around while the page stays open) - recomputes if the user object
  // arrives after the initial render (auth loads async).
  const greeting = useMemo(
    () => pickGreeting(new Date().getHours(), user?.first_name),
    [user?.first_name],
  );

  return (
    <main className="relative isolate flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <RibbonBackdrop />
      {/* Matches every other page's header shape (shrink-0, bordered,
          translucent material, a title) - this used to be its own thing, a
          dense stats bar crammed into one row, the one page whose header
          didn't read like the rest of the app. The stats it carried moved
          into content below: the hero number gets its own widget, "due
          this week" is a self-contained tinted chip beside the greeting
          rather than a subtitle line implying it continues the sentence.
          When the nav needs that spot, the chip moves to the due list. */}
      <PageHeader title={greeting} column="2xl">
        {!headerTaken && dueThisWeek}
      </PageHeader>

      {loading ? (
        <HomeSkeleton />
      ) : (
        // overflow-y-auto and padding deliberately live on different
        // elements - see items-view.tsx's identical comment.
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
            {hasAccounts ? (
              <HomeBalance />
            ) : (
              bankState === "none" && (
                <Card className={cn("py-0", GLASS)}>
                  <NoBankEmpty
                    title="No accounts yet"
                    description="Connect your bank and your spending fills in on its own, or add cash and other accounts by hand."
                  />
                </Card>
              )
            )}
            {items.length > 0 ? (
              <MonthlySpendWidget
                value={stats.monthlySpend}
                currency={currency}
                count={items.length}
                approx={items.some((i) => i.currency !== currency && monthlyEquivalent(i) > 0)}
              />
            ) : (
              <NothingTracked />
            )}
            <WishlistWidget />
            {items.length > 0 && (
              <>
                <DueList items={stats.dueSoon} detail={headerTaken && dueThisWeek} selectedId={selectedId} />
                <Card className={cn("py-0", GLASS)}>
                  <h2 className="border-b border-border px-4 py-3 text-caption2 font-medium uppercase tracking-widest text-faint">
                    Monthly spend trend
                  </h2>
                  <CardContent className="py-4">
                    <MonthlySpendChart data={stats.monthlyByType} currency={currency} />
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

// Mirrors the sticky-bar-then-content shape of the loaded view so nothing
// jumps once real data swaps in.
function HomeSkeleton() {
  return (
    <div className="p-6">
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <Card>
          <CardContent className="flex flex-col gap-1">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-7 w-40" />
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="mb-2 h-10 w-full last:mb-0" />
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <Skeleton className="mb-3 h-3 w-32" />
            <Skeleton className="h-[180px] w-full" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// The first thing Home answers: what's there, across every bank.
function HomeBalance() {
  const { view } = useExpensesView(null);
  if (!view) return <Skeleton className="h-36 w-full rounded-xl" />;
  return (
    <BalanceCard
      balance={parseFloat(view.current_balance)}
      pending={parseFloat(view.pending_amount)}
      setAside={parseFloat(view.set_aside)}
      currency={view.currency}
      primaryRate={view.primary_rate}
    />
  );
}
