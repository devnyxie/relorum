"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { getAccountBalances, getAccountHistory, type Account, type BalanceEntry, type HistoryPoint } from "@/lib/accounts-api";
import { getExpensesPage, type ExpenseTransaction } from "@/lib/bank-api";
import { DEFAULT_FILTERS } from "@/lib/expenses-filters";
import { categoryColor } from "@/lib/expense-categories";
import { Button } from "@/components/ui/button";
import { useAppState } from "@/lib/app-state";
import { agoLabel, formatPrice, shortDate } from "@/lib/domain";
import { settingsHref } from "@/lib/nav-items";
import { Card, CardContent } from "@/components/ui/card";
import { AnimatedNumber } from "./animated-number";
import { ApproxPrimary } from "./approx-primary";
import { AutosaveText } from "./autosave-field";
import { BalanceOverTimeCard } from "./balance-over-time";
import type { TooltipActivation } from "./chart-tooltip-activation";
import { GoalIcon } from "./goal-icon";
import { GLASS } from "./glass";
import { editTarget, LogTransactionSheet, type LogTarget } from "./log-transaction-sheet";

const cardStyle = { "--card-spacing": "1.5rem" } as React.CSSProperties;

// A manual account's page on Expenses: the balance its owner states (tap
// to update), what's free after goals, how it moved, the transactions they
// logged by hand and each balance update.
export function ManualAccountView({ account, activation }: { account: Account; activation: TooltipActivation }) {
  const { setAccountBalance, goals, openGoalDetail } = useAppState();
  const [entries, setEntries] = useState<BalanceEntry[] | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [logged, setLogged] = useState<ExpenseTransaction[] | null>(null);
  const [logTarget, setLogTarget] = useState<LogTarget | null>(null);

  // account is a new object whenever the accounts reload, which every
  // logged change does.
  useEffect(() => {
    let cancelled = false;
    getAccountBalances(account.id)
      .then((list) => !cancelled && setEntries(list))
      .catch(() => !cancelled && setEntries([]));
    getAccountHistory(account.id)
      .then((list) => !cancelled && setHistory(list))
      .catch(() => !cancelled && setHistory([]));
    getExpensesPage({ ...DEFAULT_FILTERS, accounts: [account.id] })
      .then((page) => !cancelled && setLogged(page.transactions))
      .catch(() => !cancelled && setLogged([]));
    return () => {
      cancelled = true;
    };
  }, [account]);

  const balance = parseFloat(account.balance ?? "0");
  const setAside = parseFloat(account.setAside);
  const updated = entries?.[0]?.date;
  const goalsHere = goals
    .filter((g) => !g.completed)
    .flatMap((g) => {
      const h = g.holdings.find((h) => h.accountId === account.id);
      return h ? [{ goal: g, amount: parseFloat(h.amount) }] : [];
    });
  const points = history.map((p) => ({ date: p.date, balance: parseFloat(p.balance) }));

  return (
    <div className="flex flex-col gap-3">
      <LogTransactionSheet target={logTarget} onClose={() => setLogTarget(null)} />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Card style={cardStyle} className={GLASS}>
          <CardContent className="flex flex-col gap-1">
            <span className="text-caption2 font-semibold uppercase tracking-wide text-faint">Balance</span>
            <span className="mt-1 text-display font-semibold tracking-tight tabular-nums text-foreground">
              <AutosaveText
                value={String(balance)}
                format={(v) => <AnimatedNumber value={parseFloat(v)} currency={account.currency} />}
                numeric="decimal"
                parse={(raw) => {
                  const n = Number(raw.trim());
                  return raw.trim() === "" || !Number.isFinite(n) || n < 0 ? null : String(n);
                }}
                onSave={(v) => setAccountBalance(account.id, Number(v))}
                ariaLabel={`${account.name} balance`}
                appearance="plain"
                className="-ml-2"
              />
            </span>
            <ApproxPrimary amount={balance} currency={account.currency} rate={account.primaryRate} className="text-caption" />
            <span className="text-caption text-muted-foreground">
              {updated ? `Updated ${agoLabel(updated).toLowerCase()}` : "Not stated yet"} · tap the amount to update it
            </span>
          </CardContent>
        </Card>

        <Card style={cardStyle} className={GLASS}>
          <CardContent className="flex flex-col gap-1">
            <span className="text-caption2 font-semibold uppercase tracking-wide text-faint">Free</span>
            <span className="mt-1 text-display font-semibold tracking-tight tabular-nums text-foreground">
              <AnimatedNumber value={Math.max(0, balance - setAside)} currency={account.currency} />
            </span>
            {goalsHere.length === 0 ? (
              <span className="text-caption text-muted-foreground">Nothing set aside for goals here</span>
            ) : (
              <ul className="mt-1 flex flex-col gap-1.5">
                {goalsHere.map(({ goal, amount }) => (
                  <li key={goal.id}>
                    <button
                      type="button"
                      onClick={() => openGoalDetail(goal.id)}
                      className="flex w-full items-center justify-between gap-3 text-left text-caption outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <GoalIcon iconKey={goal.iconKey} customIconId={goal.customIconId} size="sm" />
                        <span className="truncate text-muted-foreground">{goal.name}</span>
                      </span>
                      <span className="shrink-0 tabular-nums text-foreground">{formatPrice(amount, account.currency)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {points.length > 1 ? (
        <BalanceOverTimeCard
          points={points}
          currency={account.currency}
          activation={activation}
          step
          defaultWindow="all"
          className={GLASS}
        />
      ) : (
        <p className="px-1 text-footnote text-muted-foreground">
          Log what you spend, or update the balance now and then, and how it moves shows up here.
        </p>
      )}

      <Card className={GLASS}>
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-caption2 font-medium uppercase tracking-widest text-faint">Transactions</h3>
            <Button size="sm" onClick={() => setLogTarget({ kind: "new", accountId: account.id })}>
              <Plus />
              Add
            </Button>
          </div>
          {logged === null ? null : logged.length === 0 ? (
            <p className="text-footnote text-muted-foreground">
              Nothing logged yet. Add what you spend from {account.name} and its balance follows.
            </p>
          ) : (
            <ul className="-mx-2 flex flex-col">
              {logged.map((t) => (
                <li key={t.id}>
                  <LoggedRow
                    tx={t}
                    onOpen={() => setLogTarget(editTarget(t))}
                  />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {entries && entries.length > 0 && (
        <Card className={GLASS}>
          <CardContent className="flex flex-col gap-3">
            <h3 className="text-caption2 font-medium uppercase tracking-widest text-faint">Balance updates</h3>
            <ul className="flex flex-col divide-y divide-border/60 text-footnote tabular-nums">
              {entries.map((e, i) => {
                const amount = parseFloat(e.amount);
                const previous = entries[i + 1] ? parseFloat(entries[i + 1].amount) : null;
                const change = previous === null ? null : amount - previous;
                return (
                  <li key={e.date} className="flex items-center justify-between gap-3 py-2">
                    <span className="text-muted-foreground">{shortDate(e.date)}</span>
                    <span className="flex items-baseline gap-3">
                      {change !== null && Math.abs(change) >= 0.005 && (
                        <span className={change < 0 ? "text-caption text-destructive" : "text-caption text-(--chart-balance)"}>
                          {change < 0 ? "−" : "+"}
                          {formatPrice(Math.abs(change), account.currency)}
                        </span>
                      )}
                      <span className="text-foreground">{formatPrice(amount, account.currency)}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}

      <p className="px-1 text-caption text-muted-foreground">
        Rename or remove it in{" "}
        <Link href={settingsHref("bank")} className="text-accent hover:underline">
          Banks &amp; accounts
        </Link>
        .
      </p>
    </div>
  );
}

function LoggedRow({ tx, onOpen }: { tx: ExpenseTransaction; onOpen: () => void }) {
  const amount = parseFloat(tx.amount);
  const incoming = tx.credit_debit === "CRDT";
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span
        className="size-2 shrink-0 rounded-full"
        style={{ background: tx.category ? categoryColor(tx.category) : "var(--muted-foreground)" }}
        aria-hidden
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-footnote text-foreground">{tx.clean_merchant_name ?? tx.counterparty_name}</span>
        <span className="truncate text-caption text-muted-foreground">
          {tx.booking_date ? shortDate(tx.booking_date) : ""}
          {tx.category ? ` · ${tx.category}` : ""}
        </span>
      </span>
      <span className={incoming ? "shrink-0 text-footnote tabular-nums text-(--chart-balance)" : "shrink-0 text-footnote tabular-nums text-foreground"}>
        {incoming ? "+" : "−"}
        {formatPrice(amount, tx.currency)}
      </span>
    </button>
  );
}
