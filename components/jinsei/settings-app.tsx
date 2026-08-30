"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Download, Landmark, Loader2, RefreshCw, User as UserIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { COUNTRY_CURRENCY } from "@/lib/jinsei";
import { updateCurrency } from "@/lib/auth-api";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useAuth } from "@/lib/auth-context";
import {
  connectBank,
  downloadDebugResponse,
  downloadTransactions,
  getBankStatus,
  getBankTransactions,
  listASPSPs,
  syncBank,
  type ASPSP,
  type BankConnection,
  type BankTransaction,
  type DebugResponseKind,
} from "@/lib/bank-api";

// Erste Group trades under a different local brand per market, so the
// exact name Enable Banking expects is looked up live (via /bank/aspsps)
// rather than hardcoded - this is just a starting point for the country
// filter.
const ERSTE_COUNTRIES = [
  { code: "PL", label: "Poland" },
  { code: "AT", label: "Austria" },
  { code: "CZ", label: "Czechia" },
  { code: "SK", label: "Slovakia" },
  { code: "RO", label: "Romania" },
  { code: "HU", label: "Hungary" },
  { code: "HR", label: "Croatia" },
];

// Separate from ERSTE_COUNTRIES above (which only lists Erste's own
// markets, for finding your bank) - this is "what currency should item
// prices display in", so it also covers non-Erste countries. Kept in sync
// with COUNTRY_CURRENCY in lib/jinsei.ts.
const PROFILE_COUNTRIES = [
  { code: "US", label: "United States" },
  { code: "GB", label: "United Kingdom" },
  ...ERSTE_COUNTRIES,
];

export function SettingsApp() {
  const { user, refresh } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [connections, setConnections] = useState<BankConnection[]>([]);
  const [transactions, setTransactions] = useState<BankTransaction[]>([]);
  const [statusLoading, setStatusLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [savingCurrency, setSavingCurrency] = useState(false);

  // Reverse-lookup from the persisted currency back to a country code for
  // the select's value - several countries can share a currency (EUR), so
  // this just needs to land on any one of them, not the user's actual
  // country.
  const profileCountry =
    PROFILE_COUNTRIES.find((c) => COUNTRY_CURRENCY[c.code] === user?.currency)?.code ?? "US";

  async function handleCurrencyChange(code: string) {
    const currency = COUNTRY_CURRENCY[code];
    if (!currency) return;
    setSavingCurrency(true);
    try {
      await updateCurrency(currency);
      await refresh();
    } catch {
      toast.error("Couldn't update currency");
    } finally {
      setSavingCurrency(false);
    }
  }

  const [country, setCountry] = useState("PL");
  const [matches, setMatches] = useState<ASPSP[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [connectingName, setConnectingName] = useState<string | null>(null);
  const [downloadingKind, setDownloadingKind] = useState<DebugResponseKind | null>(null);

  const refreshStatus = useCallback(async () => {
    if (!user) return;
    setStatusLoading(true);
    try {
      const { connections } = await getBankStatus();
      setConnections(connections ?? []);
      if (connections?.length) {
        setTransactions(await getBankTransactions());
      }
    } catch {
      // Bank sync isn't configured on the server yet - leave the section
      // showing its empty "connect" state rather than erroring the page.
    } finally {
      setStatusLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const bank = searchParams.get("bank");
    if (!bank) return;
    if (bank === "connected") {
      toast.success("Bank connected");
      refreshStatus();
    } else if (bank === "denied") {
      toast.info("Bank connection cancelled");
    } else if (bank === "error") {
      toast.error("Couldn't connect to your bank");
    }
    router.replace("/settings");
  }, [searchParams, router, refreshStatus]);

  async function handleSearch() {
    setSearching(true);
    setMatches(null);
    try {
      const all = await listASPSPs(country);
      setMatches(all.filter((a) => a.name.toLowerCase().includes("erste")));
    } catch {
      toast.error("Couldn't reach the bank directory");
      setMatches([]);
    } finally {
      setSearching(false);
    }
  }

  async function handleConnect(aspsp: ASPSP) {
    if (!user) return;
    setConnectingName(aspsp.name);
    try {
      const { url } = await connectBank(aspsp.name, aspsp.country);
      window.location.href = url;
    } catch {
      toast.error("Couldn't start bank connection");
      setConnectingName(null);
    }
  }

  async function handleSync() {
    if (!user) return;
    setSyncing(true);
    try {
      const { new_transactions } = await syncBank();
      toast.success(
        new_transactions > 0
          ? `Pulled ${new_transactions} new transaction${new_transactions === 1 ? "" : "s"}`
          : "Already up to date",
      );
      setTransactions(await getBankTransactions());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  async function handleDownloadDebug(kind: DebugResponseKind) {
    setDownloadingKind(kind);
    try {
      await downloadDebugResponse(kind);
    } catch {
      toast.error(`No captured ${kind} response yet`);
    } finally {
      setDownloadingKind(null);
    }
  }

  const hasConnection = connections.length > 0;

  return (
    <main className="relative flex min-w-0 flex-1 flex-col overflow-auto bg-background">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
        <h1 className="text-[18px] font-medium tracking-tight text-foreground">
          Settings
        </h1>
      </div>

      <div className="mx-auto w-full max-w-2xl flex-1 p-6">
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserIcon className="size-4 text-muted-foreground" />
              Profile
            </CardTitle>
            <CardDescription>
              Sets the currency item prices are shown and totaled in
              throughout the app. Doesn&apos;t convert your connected bank
              account&apos;s own transactions, which stay in whatever
              currency the bank itself reports.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <label className="flex flex-col gap-1.5 text-[13px]">
              <span className="text-muted-foreground">Country</span>
              <select
                value={profileCountry}
                onChange={(e) => handleCurrencyChange(e.target.value)}
                disabled={savingCurrency}
                className="w-full max-w-xs rounded-md border border-border bg-card px-3 py-2 text-foreground focus:border-accent focus:outline-none disabled:opacity-60"
              >
                {PROFILE_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code} className="bg-popover">
                    {c.label} ({COUNTRY_CURRENCY[c.code]})
                  </option>
                ))}
              </select>
            </label>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Landmark className="size-4 text-muted-foreground" />
              Bank connection
            </CardTitle>
            <CardDescription>
              Connect your bank to pull in recent transactions automatically,
              via Enable Banking (a licensed PSD2 provider — we never see
              your bank login).
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {statusLoading ? (
              <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                Loading…
              </div>
            ) : hasConnection ? (
              <div className="flex flex-col gap-3">
                {connections.map((conn) => (
                  <div
                    key={conn.id}
                    className="rounded-lg border border-border p-3 text-[13px]"
                  >
                    <div className="font-medium text-foreground">
                      {conn.aspsp_name}
                    </div>
                    <ul className="mt-1 flex flex-col gap-0.5 text-muted-foreground">
                      {conn.accounts.map((acc) => (
                        <li key={acc.id}>
                          {acc.name || acc.iban || "Account"}{" "}
                          {acc.currency && (
                            <span className="text-faint">· {acc.currency}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSync}
                  disabled={syncing || !user}
                  className="self-start"
                >
                  {syncing ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="size-3.5" />
                  )}
                  Sync transactions
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="h-8 rounded-lg border border-border bg-background px-2 text-[13px] text-foreground"
                  >
                    {ERSTE_COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleSearch}
                    disabled={searching || !user}
                  >
                    {searching && <Loader2 className="size-3.5 animate-spin" />}
                    Find Erste
                  </Button>
                </div>

                {matches !== null &&
                  (matches.length === 0 ? (
                    <p className="text-[13px] text-muted-foreground">
                      No match for Erste in that country.
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {matches.map((a) => (
                        <li
                          key={`${a.name}-${a.country}`}
                          className="flex items-center justify-between rounded-lg border border-border p-3"
                        >
                          <span className="text-[13px] text-foreground">
                            {a.name}
                          </span>
                          <Button
                            size="sm"
                            onClick={() => handleConnect(a)}
                            disabled={connectingName !== null}
                          >
                            {connectingName === a.name && (
                              <Loader2 className="size-3.5 animate-spin" />
                            )}
                            Connect
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ))}
              </div>
            )}
          </CardContent>
        </Card>

        {hasConnection && (
          <Card className="mt-4">
            <CardHeader>
              <CardTitle>Recent transactions</CardTitle>
              {transactions.length > 0 && (
                <CardAction>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => downloadTransactions(transactions)}
                    aria-label="Download transactions"
                    title="Download as JSON - already loaded, no request sent"
                  >
                    <Download className="size-3.5" />
                  </Button>
                </CardAction>
              )}
            </CardHeader>
            <CardContent>
              {transactions.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">
                  No transactions yet — hit Sync above.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <tbody>
                      {transactions.map((tx) => (
                        <tr key={tx.id} className="border-b border-border/50 last:border-0">
                          <td className="py-1.5 pr-3 text-muted-foreground">
                            {tx.booking_date ?? "—"}
                          </td>
                          <td className="py-1.5 pr-3 text-foreground">
                            {tx.counterparty_name || tx.description || "—"}
                          </td>
                          <td
                            className={`py-1.5 text-right tabular-nums ${
                              tx.credit_debit === "DBIT"
                                ? "text-foreground"
                                : "text-type-consumable"
                            }`}
                          >
                            {tx.credit_debit === "DBIT" ? "-" : "+"}
                            {tx.amount} {tx.currency}
                          </td>
                          <td
                            className="py-1.5 pl-3 text-right tabular-nums text-muted-foreground"
                            title="Balance after this transaction"
                          >
                            {tx.balance_after_amount != null
                              ? `${tx.balance_after_amount} ${tx.balance_after_currency ?? ""}`
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Development</CardTitle>
            <CardDescription>
              Temporary — the bank&apos;s raw wire format from the last sync,
              for debugging the integration itself (not your data — use the
              download icon on Recent transactions for that, which doesn&apos;t
              touch the bank&apos;s API at all).
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleDownloadDebug("session")}
              disabled={downloadingKind !== null}
            >
              {downloadingKind === "session" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Download className="size-3.5" />
              )}
              Session JSON
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleDownloadDebug("transactions")}
              disabled={downloadingKind !== null}
            >
              {downloadingKind === "transactions" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Download className="size-3.5" />
              )}
              Transactions JSON
            </Button>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
