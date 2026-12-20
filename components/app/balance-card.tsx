"use client";

import { ChevronRight } from "lucide-react";
import { AnimatedNumber } from "./animated-number";
import { ApproxPrimary } from "./approx-primary";
import { StatBarRow, StatCard } from "./stat-card";
import { formatPrice } from "@/lib/domain";
import { cn } from "@/lib/utils";

export type BalanceShare = {
  id: string;
  label: string;
  color: string;
};

// What's free leads, the total it comes from on one line under it ("free
// of ..."); what wishes hold of the rest is the sheet's job, which keeps the
// card as short as Flexible and Spent beside it.
export function BalanceCard({
  balance,
  pending,
  setAside,
  currency,
  primaryRate,
  breakdown,
  onOpen,
}: {
  balance: number;
  pending: number;
  setAside: number;
  currency: string;
  primaryRate: number | null;
  // Where the balance sits, when it spans accounts (the Overview).
  breakdown?: BalanceShare[];
  // Opens where each penny is; the card stays static without it.
  onOpen?: () => void;
}) {
  const free = balance - setAside;
  const accounts = breakdown && breakdown.length >= 2 ? breakdown : null;

  const card = (
    <StatCard
      label="Balance"
      accessory={
        onOpen && <ChevronRight className="size-4 text-faint transition-transform group-hover:translate-x-0.5" />
      }
      footer={accounts && <AccountDots accounts={accounts} />}
    >
      <span
        className={cn(
          "mt-1 text-display font-semibold tracking-tight tabular-nums",
          free < 0 ? "text-destructive" : "text-foreground",
        )}
      >
        <AnimatedNumber value={free} currency={currency} />
      </span>
      <FreeOfTotal free={free} balance={balance} setAside={setAside} pending={pending} currency={currency} />
      <ApproxPrimary amount={free} currency={currency} rate={primaryRate} className="text-caption" />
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

// The line under a free amount: "free of" the total when wishes hold part
// of it, and anything the bank hasn't booked yet. Shared with the sheet.
export function FreeOfTotal({
  free,
  balance,
  setAside,
  pending,
  currency,
}: {
  free: number;
  balance: number;
  setAside: number;
  pending: number;
  currency: string;
}) {
  if (free < 0) {
    return (
      <span className="text-caption text-destructive">
        Set aside {formatPrice(-free, currency)} more than you have
      </span>
    );
  }
  const parts = [
    setAside > 0 && `free of ${formatPrice(balance, currency)}`,
    pending > 0 && `+${formatPrice(pending, currency)} pending`,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return <span className="text-caption tabular-nums text-muted-foreground">{parts.join(" · ")}</span>;
}

// One dot per account, in the colour its tab and saving bars use; the amounts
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
