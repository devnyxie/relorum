"use client";

import { ChevronRight } from "lucide-react";
import { AnimatedNumber } from "./animated-number";
import { ApproxPrimary } from "./approx-primary";
import { StatBarRow, StatCard } from "./stat-card";
import { formatPrice } from "@/lib/domain";
import { cn } from "@/lib/utils";

const GOALS = "var(--goals)";

export type BalanceShare = {
  id: string;
  label: string;
  color: string;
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
  onOpen,
}: {
  balance: number;
  pending: number;
  goals: number;
  currency: string;
  primaryRate: number | null;
  // Where the balance sits, when it spans accounts (the Overview).
  breakdown?: BalanceShare[];
  // Opens where each penny is; the card stays static without it.
  onOpen?: () => void;
}) {
  const hasGoals = goals > 0;
  const free = balance - goals;
  const context = [
    hasGoals && `${formatPrice(balance, currency)} in total`,
    pending > 0 && `+${formatPrice(pending, currency)} pending`,
  ].filter(Boolean);
  const accounts = breakdown && breakdown.length >= 2 ? breakdown : null;

  const card = (
    <StatCard
      label="Balance"
      accessory={
        onOpen && <ChevronRight className="size-4 text-faint transition-transform group-hover:translate-x-0.5" />
      }
      footer={accounts && <AccountDots accounts={accounts} />}
    >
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
  if (!onOpen) return card;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Balance, show where it is"
      className="group rounded-xl text-left transition-transform active:scale-[0.99]"
    >
      {card}
    </button>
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

// One dot per account, in the colour its tab and goal bars use; the amounts
// are in the sheet, so the card stays as short as the ones beside it.
function AccountDots({ accounts }: { accounts: BalanceShare[] }) {
  return (
    <StatBarRow>
      <span className="flex items-center gap-1" aria-hidden>
        {accounts.map((s) => (
          <span key={s.id} className="size-2 rounded-full" style={{ backgroundColor: s.color }} title={s.label} />
        ))}
      </span>
      <span className="truncate text-caption text-muted-foreground">
        {accounts.map((s) => s.label).join(", ")}
      </span>
    </StatBarRow>
  );
}
