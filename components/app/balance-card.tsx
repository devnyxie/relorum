"use client";

import { AnimatedNumber } from "./animated-number";
import { ApproxPrimary } from "./approx-primary";
import { StatCard } from "./stat-card";
import { formatPrice } from "@/lib/domain";
import { cn } from "@/lib/utils";

const GOALS = "var(--goals)";

export type BalanceShare = {
  id: string;
  label: string;
  color: string;
  // In the account's own currency.
  amount: number;
  currency: string;
};

// Goals only label money that stays in the bank, so the card splits it:
// what's free and what goals hold, one under the other; the bank total and pending
// read under them as the whole they come from.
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
  const hasGoals = goals > 0;
  const free = balance - goals;
  const context = [
    hasGoals && `${formatPrice(balance, currency)} in the bank`,
    pending > 0 && `+${formatPrice(pending, currency)} pending`,
  ].filter(Boolean);
  const accounts = breakdown && breakdown.length >= 2 ? breakdown : null;

  return (
    <StatCard label="Balance" footer={accounts && <AccountChips accounts={accounts} />}>
      {/* Stacked: a third of the page can't fit the two side by side once
          the balance has five digits. */}
      <div className="mt-1 flex flex-col gap-1.5">
        <Figure caption={hasGoals ? "Free" : undefined}>
          <span
            className={cn(
              "text-display font-semibold tracking-tight tabular-nums",
              free < 0 ? "text-destructive" : "text-foreground",
            )}
          >
            <AnimatedNumber value={free} currency={currency} />
          </span>
        </Figure>
        {hasGoals && (
          <Figure caption="In goals">
            <span className="text-title3 font-semibold tabular-nums" style={{ color: GOALS }}>
              {formatPrice(goals, currency)}
            </span>
          </Figure>
        )}
      </div>
      <ApproxPrimary amount={free} currency={currency} rate={primaryRate} className="text-caption" />
      {free < 0 && (
        <span className="text-caption text-destructive">
          Goals hold {formatPrice(-free, currency)} more than you have
        </span>
      )}
      {context.length > 0 && (
        <span className="text-caption tabular-nums text-muted-foreground">{context.join(" · ")}</span>
      )}
    </StatCard>
  );
}

function Figure({ caption, className, children }: { caption?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-col", className)}>
      {children}
      {caption && <span className="text-caption text-muted-foreground">{caption}</span>}
    </div>
  );
}

// Each account in its own currency and colour - the colour its tab and
// goal bars use too.
function AccountChips({ accounts }: { accounts: BalanceShare[] }) {
  return (
    <ul aria-label="Accounts" className="flex flex-wrap gap-1.5 text-caption2 tabular-nums">
      {accounts.map((s) => (
        <li key={s.id} className="flex min-w-0 items-center gap-1.5 rounded-full bg-foreground/5 py-0.5 pr-2 pl-1.5">
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
          <span className="truncate text-muted-foreground">{s.label}</span>
          <span className="shrink-0 text-foreground">{formatPrice(s.amount, s.currency)}</span>
        </li>
      ))}
    </ul>
  );
}
