"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, Download } from "lucide-react";
import { useAppState } from "@/lib/app-state";
import { downloadTransactions, getBankTransactions, type BankTransaction } from "@/lib/bank-api";
import { formatPrice, shortDate } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SettingsSection } from "../settings-list";

const RECENT_SHOWN = 5;

// The raw feed, exactly as banks sent it - names and categories get cleaned
// up on Expenses, not here.
export function RecentTransactionsSection() {
  const { bankSyncCount, bankConnections } = useAppState();
  const [transactions, setTransactions] = useState<BankTransaction[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const multipleAccounts = bankConnections.reduce((n, c) => n + c.accounts.length, 0) > 1;

  useEffect(() => {
    getBankTransactions()
      .then(setTransactions)
      .catch(() => setTransactions([]));
  }, [bankSyncCount]);

  const action = (
    <>
      {transactions && transactions.length > 0 && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Download as JSON"
          title="Download as JSON"
          onClick={() => downloadTransactions(transactions)}
        >
          <Download />
        </Button>
      )}
      <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/expenses" />}>
        Expenses
        <ArrowUpRight />
      </Button>
    </>
  );
  const description = "As your bank sent them, before names and categories are cleaned up.";

  if (transactions === null) {
    return (
      <SettingsSection title="Recent transactions" description={description} action={action}>
        <Skeleton className="h-10 w-full" />
      </SettingsSection>
    );
  }

  const shown = showAll ? transactions : transactions.slice(0, RECENT_SHOWN);
  return (
    <SettingsSection title="Recent transactions" description={description} action={action}>
      {transactions.length === 0 ? (
        <p className="text-footnote text-muted-foreground">No transactions yet. Sync a bank to pull them in.</p>
      ) : (
        <>
          {shown.map((tx) => {
            const debit = tx.credit_debit === "DBIT";
            return (
              <div key={tx.id} className="flex items-center justify-between gap-4 py-3!">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate font-mono text-caption text-muted-foreground">
                    {tx.counterparty_name || tx.description || "Unknown"}
                  </span>
                  <span className="text-caption2 text-faint">
                    {tx.booking_date ? shortDate(tx.booking_date) : "Pending"}
                    {multipleAccounts && tx.account_name ? ` · ${tx.account_name}` : ""}
                  </span>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
                  <span className={cn("text-footnote", debit ? "text-foreground" : "text-type-consumable")}>
                    {debit ? "-" : "+"}
                    {formatPrice(parseFloat(tx.amount), tx.currency)}
                  </span>
                  {tx.balance_after_amount != null && (
                    <span className="text-caption2 text-faint" title="Balance after this transaction">
                      {formatPrice(parseFloat(tx.balance_after_amount), tx.balance_after_currency ?? tx.currency)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          {transactions.length > RECENT_SHOWN && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
              className="flex items-center justify-center gap-1 py-2.5! text-caption text-muted-foreground transition-colors hover:text-foreground"
            >
              <ChevronDown className={cn("size-3.5 transition-transform", showAll && "rotate-180")} />
              {showAll ? "Show fewer" : `Show all ${transactions.length}`}
            </button>
          )}
        </>
      )}
    </SettingsSection>
  );
}
