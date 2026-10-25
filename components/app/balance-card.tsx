"use client";

import { AnimatedNumber } from "./animated-number";
import { ApproxPrimary } from "./approx-primary";
import { StatBarRow, StatCard } from "./stat-card";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { formatPrice } from "@/lib/domain";
import { cn } from "@/lib/utils";

// Goals are only labels on money that stays in the account, so the goals
// total is shown as part of the balance (a pill), not subtracted from it.
export function BalanceCard({
  balance,
  pending,
  goals,
  currency,
  primaryRate,
  breakdown,
}: {
  balance: number;
  pending: number;
  goals: number;
  currency: string;
  primaryRate: number | null;
  // Where the balance sits, when it spans accounts (the Overview).
  breakdown?: BalanceShare[];
}) {
  return (
    <StatCard
      label="Balance"
      accessory={
        goals > 0 && (
          <span
            className="rounded-full px-2 py-0.5 text-caption2 font-medium tabular-nums"
            style={{ backgroundColor: "color-mix(in srgb, var(--goals) 18%, transparent)", color: "var(--goals)" }}
          >
            {formatPrice(goals, currency)} in goals
          </span>
        )
      }
      footer={breakdown && breakdown.length >= 2 && <AccountsBreakdown shares={breakdown} />}
    >
        <span className="mt-1 text-display font-semibold tracking-tight tabular-nums text-foreground">
          <AnimatedNumber value={balance} currency={currency} />
        </span>
        <ApproxPrimary amount={balance} currency={currency} rate={primaryRate} className="text-caption" />
        {pending > 0 && (
          <span className="text-caption tabular-nums text-muted-foreground">
            {formatPrice(pending, currency)} pending
          </span>
        )}

        {/* Alternative kept on request: "Free" and "Goals" as two columns
            under the balance, instead of the pill above. Swap in by removing
            the pill and uncommenting this.
        {goals > 0 && (
          <div className="mt-2 grid grid-cols-2 gap-3 border-t border-border pt-2.5 text-caption tabular-nums">
            <div className="flex flex-col">
              <span className="text-muted-foreground">Free</span>
              <span className="font-medium text-foreground">
                {formatPrice(Math.max(0, balance - goals), currency)}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--goals)" }} />
                Goals
              </span>
              <span className="font-medium text-foreground">{formatPrice(goals, currency)}</span>
            </div>
          </div>
        )}
        */}
    </StatCard>
  );
}

export type BalanceShare = {
  id: string;
  label: string;
  color: string;
  // In the account's own currency; rate converts it to the primary one.
  amount: number;
  currency: string;
  rate: number | null;
};

// One line until asked: a thin bar of each account's share (in its color)
// and a count; tapping it lists each account in its own currency.
function AccountsBreakdown({ shares }: { shares: BalanceShare[] }) {
  const [open, setOpen] = useState(false);
  const inPrimary = shares.map((s) => Math.max(0, s.amount * (s.rate ?? 0)));
  const total = inPrimary.reduce((sum, v) => sum + v, 0);

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <StatBarRow>
        <span className="flex h-1 flex-1 gap-px overflow-hidden rounded-full bg-foreground/10" aria-hidden>
          {total > 0 &&
            shares.map((s, i) => (
              <span key={s.id} className="h-full" style={{ width: `${(inPrimary[i] / total) * 100}%`, backgroundColor: s.color }} />
            ))}
        </span>
        <span className="flex shrink-0 items-center gap-0.5 text-caption text-muted-foreground">
          {shares.length} accounts
          <ChevronDown className={cn("size-3.5 transition-transform", !open && "-rotate-90")} aria-hidden />
        </span>
        </StatBarRow>
      </button>
      {open && (
        <ul className="flex flex-col gap-1 text-caption tabular-nums">
          {shares.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2">
                <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
                <span className="truncate text-muted-foreground">{s.label}</span>
              </span>
              <span className="shrink-0 text-foreground">
                {formatPrice(s.amount, s.currency)}
                <ApproxPrimary amount={s.amount} currency={s.currency} rate={s.rate} className="ml-1.5" />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
