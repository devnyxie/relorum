"use client";

import { motion } from "motion/react";
import { AnimatedNumber } from "./animated-number";
import { FreeOfTotal } from "./balance-card";
import { LegendRow } from "./legend-row";
import { DetailSheet } from "@/components/app/detail-sheet";
import { SheetToolbar, useScrolled } from "@/components/app/sheet-toolbar";
import { accountColor, accountLabel, type Account } from "@/lib/accounts-api";
import { wishName, type Wish } from "@/lib/wishes-api";
import { formatPrice } from "@/lib/domain";

const SET_ASIDE = "var(--set-aside)";

type AccountShare = {
  account: Account;
  label: string;
  color: string;
  balance: number;
  // In the primary currency, for the bar.
  weight: number;
  holdings: { wish: Wish; amount: number }[];
  free: number;
};

// Where the balance is: each account, what open wishes hold on it, and
// what's left free there - every amount in the account's own currency.
export function BalanceSheet({
  open,
  onClose,
  balance,
  setAside,
  pending,
  currency,
  accounts,
  wishes,
}: {
  open: boolean;
  onClose: () => void;
  balance: number;
  setAside: number;
  pending: number;
  currency: string;
  accounts: Account[];
  wishes: Wish[];
}) {
  const { scrolled, onScroll } = useScrolled();
  const free = balance - setAside;
  const shares = accountShares(accounts, wishes);
  const excluded = accounts.filter((a) => a.excluded);
  const saving = wishes.filter((w) => !w.outcome && w.holdings.some((h) => parseFloat(h.amount) > 0)).length;

  return (
    <DetailSheet open={open} onOpenChange={(open) => !open && onClose()} title="Balance">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto" onScroll={onScroll}>
        <SheetToolbar
          scrolled={scrolled}
          onClose={onClose}
          leading={<span className="pl-2 text-footnote text-muted-foreground">Balance</span>}
        />
        <div className="mx-auto flex w-full max-w-xl flex-col gap-7 px-5 pb-8 pt-4 md:px-8">
          <div className="flex flex-col gap-1">
            <span className="text-display font-semibold leading-tight tracking-tight tabular-nums text-foreground">
              <AnimatedNumber value={free} currency={currency} delay={0.15} />
            </span>
            <FreeOfTotal free={free} balance={balance} setAside={setAside} pending={pending} currency={currency} />
            {setAside > 0 && (
              <span className="mt-2 flex items-baseline gap-1.5">
                <span className="text-title3 font-semibold tabular-nums" style={{ color: SET_ASIDE }}>
                  {formatPrice(setAside, currency)}
                </span>
                <span className="text-caption text-muted-foreground">
                  set aside for {saving === 1 ? "1 wish" : `${saving} wishes`}
                </span>
              </span>
            )}
          </div>

          <section className="flex flex-col gap-3">
            <h3 className="text-subhead font-semibold text-foreground">Where it is</h3>
            <AccountsBar shares={shares} />
            <div className="flex flex-col gap-2 text-footnote">
              {shares.map((s) => (
                <LegendRow key={s.account.id} color={s.color} label={s.label} value={formatPrice(s.balance, s.account.currency)} />
              ))}
              <div className="mt-1 flex items-center justify-between gap-3 border-t pt-2.5">
                <span className="text-muted-foreground">In total</span>
                <span className="font-medium tabular-nums text-foreground">{formatPrice(balance, currency)}</span>
              </div>
              {setAside > 0 && (
                <>
                  <LegendRow color={SET_ASIDE} label="Set aside for wishes" value={`−${formatPrice(setAside, currency)}`} />
                  <div className="flex items-center justify-between gap-3 border-t pt-2.5">
                    <span className="font-medium text-foreground">Free</span>
                    <span className={`font-semibold tabular-nums ${free < 0 ? "text-destructive" : "text-foreground"}`}>
                      {formatPrice(free, currency)}
                    </span>
                  </div>
                </>
              )}
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <h3 className="text-subhead font-semibold text-foreground">Account by account</h3>
            {shares.map((s) => (
              <AccountBreakdown key={s.account.id} share={s} />
            ))}
            {excluded.length > 0 && (
              <p className="text-caption leading-relaxed text-muted-foreground">
                {excluded.map((a) => accountLabel(a, accounts)).join(", ")}{" "}
                {excluded.length === 1 ? "isn't" : "aren't"} counted: there's no exchange rate for{" "}
                {excluded.length === 1 ? "its currency" : "their currencies"} yet.
              </p>
            )}
          </section>
        </div>
      </div>
    </DetailSheet>
  );
}

function accountShares(accounts: Account[], wishes: Wish[]): AccountShare[] {
  const open = wishes.filter((w) => !w.outcome);
  return accounts
    .filter((a) => !a.excluded && a.balance !== null)
    .map((account) => {
      const balance = parseFloat(account.balance!);
      return {
        account,
        label: accountLabel(account, accounts),
        color: accountColor(account.id, accounts),
        balance,
        weight: Math.max(0, balance * (account.primaryRate ?? 1)),
        holdings: open
          .map((wish) => ({
            wish,
            amount: parseFloat(wish.holdings.find((h) => h.accountId === account.id)?.amount ?? "0"),
          }))
          .filter((h) => h.amount > 0),
        free: balance - parseFloat(account.setAside),
      };
    });
}

function AccountsBar({ shares }: { shares: AccountShare[] }) {
  const total = shares.reduce((sum, s) => sum + s.weight, 0);
  if (total <= 0) return null;
  return (
    <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-foreground/10" aria-hidden>
      {shares
        .filter((s) => s.weight > 0)
        .map((s, i) => (
          <motion.div
            key={s.account.id}
            className="h-full first:rounded-l-full last:rounded-r-full"
            style={{ backgroundColor: s.color }}
            initial={{ width: 0 }}
            animate={{ width: `${(s.weight / total) * 100}%` }}
            transition={{ duration: 0.6, delay: 0.1 + i * 0.05, ease: [0.22, 1, 0.36, 1] }}
          />
        ))}
    </div>
  );
}

function AccountBreakdown({ share }: { share: AccountShare }) {
  const { account, label, color, balance, holdings, free } = share;
  const money = (n: number) => formatPrice(n, account.currency);
  return (
    <dl className="flex flex-col divide-y divide-border/60 rounded-lg bg-muted/50 text-footnote *:px-3 *:py-2.5">
      <div className="flex items-center justify-between gap-3">
        <dt className="flex min-w-0 items-center gap-2 font-medium text-foreground">
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
          <span className="truncate">{label}</span>
          {account.kind === "manual" && <span className="shrink-0 font-normal text-muted-foreground">entered by you</span>}
        </dt>
        <dd className="shrink-0 font-medium tabular-nums text-foreground">{money(balance)}</dd>
      </div>
      {holdings.map(({ wish, amount }) => (
        <div key={wish.id} className="flex items-center justify-between gap-3">
          <dt className="flex min-w-0 items-center gap-2 text-muted-foreground">
            <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: SET_ASIDE }} aria-hidden />
            <span className="truncate">For {wishName(wish)}</span>
          </dt>
          <dd className="shrink-0 tabular-nums text-muted-foreground">−{money(amount)}</dd>
        </div>
      ))}
      {holdings.length > 0 && (
        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">Free here</dt>
          <dd className={`shrink-0 font-medium tabular-nums ${free < 0 ? "text-destructive" : "text-foreground"}`}>{money(free)}</dd>
        </div>
      )}
    </dl>
  );
}
