"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronDown, ChevronUp, Download, Landmark, Loader2, LogOut, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { BankPicker } from "@/components/app/bank-picker";
import { LoadError } from "@/components/app/load-error";
import { PaymentSeriesSuggestions } from "@/components/app/payment-series-suggestions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import {
  disconnectBank,
  downloadTransactions,
  getBankTransactions,
  type BankTransaction,
} from "@/lib/bank-api";
import { formatPrice } from "@/lib/domain";
import { useConfirm } from "@/lib/use-confirm";

// What the connect callback's redirect reports. The first sync is already
// running on the server by then; the shared bank status follows it.
const CONNECT_RESULTS: Record<string, () => void> = {
  connected: () => toast.success("Bank connected", { id: "bank-result" }),
  denied: () => toast.info("Bank connection cancelled", { id: "bank-result" }),
  error: () => toast.error("Couldn't connect to your bank", { id: "bank-result" }),
};

export function BankConnectionCard() {
  const { refresh } = useAuth();
  const { bankState, bankConnections, bankSync, bankSyncing, bankSyncCount, refreshBank, syncBank } =
    useAppState();
  const searchParams = useSearchParams();
  const { confirm, dialog } = useConfirm();
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);

  // The param is consumed before anything else, so a re-run or remount
  // finds nothing left to act on.
  const connectResult = searchParams.get("bank");
  useEffect(() => {
    if (!connectResult) return;
    window.history.replaceState(null, "", window.location.pathname);
    CONNECT_RESULTS[connectResult]?.();
    if (connectResult === "connected") {
      refreshBank();
      // The server aligns the user's currency with the bank's on connect.
      refresh();
    }
  }, [connectResult, refreshBank, refresh]);

  async function handleDisconnect(connectionId: string) {
    const confirmed = await confirm({
      title: "Sign out of this bank connection?",
      description:
        "This deletes its synced transactions too - you'll need to reconnect and sync again to get them back.",
      confirmLabel: "Disconnect",
      destructive: true,
    });
    if (!confirmed) return;
    setDisconnectingId(connectionId);
    try {
      await disconnectBank(connectionId);
      await refreshBank();
      toast.success("Bank disconnected");
    } catch {
      toast.error("Couldn't disconnect bank");
    } finally {
      setDisconnectingId(null);
    }
  }

  return (
    <Card id="bank">
      {dialog}
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Landmark className="size-4 text-muted-foreground" />
          Bank connection
        </CardTitle>
        <CardDescription>
          Connect your bank to pull in recent transactions automatically, via Enable Banking (a
          licensed PSD2 provider — we never see your bank login).
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {bankState === "loading" ? (
          <BankConnectionSkeleton />
        ) : bankState === "error" ? (
          <LoadError title="Couldn't load your bank connection" onRetry={refreshBank} />
        ) : bankState === "none" ? (
          <BankPicker />
        ) : (
          <div className="flex flex-col gap-4 animate-fade-in">
            <div className="flex flex-col gap-3">
              {bankConnections.map((conn) => (
                <div
                  key={conn.id}
                  className="flex items-start justify-between gap-3 rounded-lg bg-raised p-3 text-footnote"
                >
                  <div>
                    <div className="font-medium text-foreground">{conn.aspsp_name}</div>
                    <ul className="mt-1 flex flex-col gap-0.5 text-muted-foreground">
                      {conn.accounts.map((acc) => (
                        <li key={acc.id}>
                          {acc.name || acc.iban || "Account"}{" "}
                          {acc.currency && <span className="text-faint">· {acc.currency}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDisconnect(conn.id)}
                    disabled={disconnectingId !== null}
                  >
                    {disconnectingId === conn.id ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <LogOut className="size-3.5" />
                    )}
                    Sign out
                  </Button>
                </div>
              ))}
              <SyncControl
                syncing={bankSyncing}
                nextSyncAt={bankSync?.next_sync_at ?? null}
                onSync={syncBank}
              />
            </div>

            <PaymentSeriesSuggestions refreshSignal={bankSyncCount} />
            <RecentBankTransactions refreshSignal={bankSyncCount} />

            <div className="flex flex-col gap-4 border-t border-border pt-4">
              <div className="flex flex-col gap-0.5">
                <h3 className="text-footnote font-medium text-foreground">Add another bank</h3>
                <p className="text-caption text-muted-foreground">
                  Got accounts somewhere else too? Connect that bank as well, and its transactions sync alongside.
                </p>
              </div>
              <BankPicker />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Mirrors a connected bank's shape (an account row + the sync button) so
// nothing jumps once the real status swaps in.
function BankConnectionSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-16 w-full rounded-lg" />
      <Skeleton className="h-8 w-40" />
    </div>
  );
}

function formatRemaining(ms: number): string {
  const totalMinutes = Math.ceil(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function SyncControl({
  syncing,
  nextSyncAt,
  onSync,
}: {
  syncing: boolean;
  nextSyncAt: string | null;
  onSync: () => void;
}) {
  // Ticks the "next sync in…" hint down without re-polling the server.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!nextSyncAt) return;
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, [nextSyncAt]);

  const remaining = nextSyncAt ? new Date(nextSyncAt).getTime() - now : 0;
  const coolingDown = remaining > 0;

  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" onClick={onSync} disabled={syncing || coolingDown} className="self-start">
        {syncing ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
        {syncing ? "Syncing…" : "Sync transactions"}
      </Button>
      {!syncing && coolingDown && (
        <p className="text-caption text-faint">Next sync available in {formatRemaining(remaining)}</p>
      )}
    </div>
  );
}

function RecentBankTransactions({ refreshSignal }: { refreshSignal: number }) {
  const [transactions, setTransactions] = useState<BankTransaction[]>([]);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    getBankTransactions()
      .then(setTransactions)
      .catch(() => setTransactions([]));
  }, [refreshSignal]);

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <div className="flex items-center justify-between">
        <h3 className="text-footnote font-medium text-foreground">Recent transactions</h3>
        {transactions.length > 0 && (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => downloadTransactions(transactions)}
              aria-label="Download transactions"
              title="Download as JSON - already loaded, no request sent"
            >
              <Download className="size-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setExpanded((v) => !v)}
              aria-label={expanded ? "Hide transactions" : "Show transactions"}
              aria-expanded={expanded}
            >
              {expanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
            </Button>
          </div>
        )}
      </div>
      {transactions.length === 0 ? (
        <p className="text-footnote text-muted-foreground">No transactions yet — hit Sync above.</p>
      ) : (
        expanded && (
          <div className="overflow-x-auto">
            <table className="w-full text-footnote">
              <tbody>
                {transactions.map((tx) => (
                  <tr key={tx.id} className="last:[&_td]:border-b-0">
                    <td className="border-b border-border/50 py-1.5 pr-3 text-muted-foreground">
                      {tx.booking_date ?? "—"}
                    </td>
                    <td className="border-b border-border/50 py-1.5 pr-3 text-foreground">
                      <span
                        className="block max-w-55 truncate"
                        title={tx.counterparty_name || tx.description || "—"}
                      >
                        {tx.counterparty_name || tx.description || "—"}
                      </span>
                    </td>
                    <td
                      className={`border-b border-border/50 py-1.5 text-right tabular-nums ${
                        tx.credit_debit === "DBIT" ? "text-foreground" : "text-type-consumable"
                      }`}
                    >
                      {tx.credit_debit === "DBIT" ? "-" : "+"}
                      {formatPrice(parseFloat(tx.amount), tx.currency)}
                    </td>
                    <td
                      className="border-b border-border/50 py-1.5 pl-3 text-right tabular-nums text-muted-foreground"
                      title="Balance after this transaction"
                    >
                      {tx.balance_after_amount != null
                        ? formatPrice(
                            parseFloat(tx.balance_after_amount),
                            tx.balance_after_currency ?? tx.currency,
                          )
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </div>
  );
}
