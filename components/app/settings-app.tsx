"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  Download,
  Landmark,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  PiggyBank,
  RefreshCw,
  ShieldCheck,
  Tag,
  Trash2,
  User as UserIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  updateCategorizationOptIn,
  updateCountry,
  updateCurrency,
} from "@/lib/auth-api";
import {
  contributeSavingsGoal,
  createSavingsGoal,
  deleteSavingsGoal,
  getSavingsGoals,
  resetSavingsGoal,
  updateSavingsGoal,
  type SavingsGoal,
} from "@/lib/savings-api";
import { SavingsBattery } from "@/components/app/savings-battery";
import { formatPrice } from "@/lib/domain";
import { PaymentSeriesSuggestions } from "@/components/app/payment-series-suggestions";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useAuth } from "@/lib/auth-context";
import { useConfirm } from "@/lib/use-confirm";
import {
  connectBank,
  disconnectBank,
  downloadTransactions,
  getBankStatus,
  getBankTransactions,
  listASPSPs,
  syncBank,
  type BankConnection,
  type BankSyncStatus,
  type BankTransaction,
} from "@/lib/bank-api";
import { matchPolandBanks, type PolandBankTile } from "@/lib/pl-banks";

// Country and currency are independent settings - country is also what
// server/items.go's userToday uses to compute "today" for fixed-cadence
// predicted-next roll-forward (a server clock alone can't know a specific
// user's local calendar day). Unrelated to bank search, which is
// Poland-only for now (no search UI/country picker - see the connect-bank
// effect below).
const COUNTRIES = [
  { code: "US", label: "United States" },
  { code: "GB", label: "United Kingdom" },
  { code: "PL", label: "Poland" },
  { code: "AT", label: "Austria" },
  { code: "CZ", label: "Czechia" },
  { code: "SK", label: "Slovakia" },
  { code: "RO", label: "Romania" },
  { code: "HU", label: "Hungary" },
  { code: "HR", label: "Croatia" },
  { code: "DK", label: "Denmark" },
];

// Kept in sync with allowedCurrencies in server/user.go.
const CURRENCIES = [
  { code: "USD", label: "US Dollar" },
  { code: "EUR", label: "Euro" },
  { code: "GBP", label: "British Pound" },
  { code: "PLN", label: "Polish Złoty" },
  { code: "CZK", label: "Czech Koruna" },
  { code: "HUF", label: "Hungarian Forint" },
  { code: "RON", label: "Romanian Leu" },
  { code: "DKK", label: "Danish Krone" },
];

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

export function SettingsApp() {
  const { user, refresh, logout } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [signingOut, setSigningOut] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await logout();
      router.push("/marketing");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to sign out");
      setSigningOut(false);
    }
  }

  const [connections, setConnections] = useState<BankConnection[]>([]);
  const [transactions, setTransactions] = useState<BankTransaction[]>([]);
  const [showTransactions, setShowTransactions] = useState(false);
  // Starts true, not false - same reasoning as expenses-app.tsx's
  // summaryLoading: refreshStatus() early-returns without touching this
  // while auth is still resolving, so starting at false let the page show
  // "not connected" before the real status ever loaded.
  const [statusLoading, setStatusLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  // Bumped after a sync reports new_transactions > 0 - the only signal
  // PaymentSeriesSuggestions needs to know it's worth refetching right
  // now instead of waiting for the next page load.
  const [paymentSeriesRefresh, setPaymentSeriesRefresh] = useState(0);
  const [syncStatus, setSyncStatus] = useState<BankSyncStatus | null>(null);
  const [savingCurrency, setSavingCurrency] = useState(false);
  const [savingCountry, setSavingCountry] = useState(false);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);

  async function handleCurrencyChange(currency: string) {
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

  async function handleCountryChange(country: string) {
    setSavingCountry(true);
    try {
      await updateCountry(country);
      await refresh();
    } catch {
      toast.error("Couldn't update country");
    } finally {
      setSavingCountry(false);
    }
  }

  const [goals, setGoals] = useState<SavingsGoal[]>([]);

  // goalFormOpen is "add" (creating a new goal), an existing goal's id
  // (editing that row in place), or null (nothing open). One shared set of
  // form fields covers both add and edit - only one form is ever open at a
  // time.
  const [goalFormOpen, setGoalFormOpen] = useState<"add" | string | null>(null);
  const [goalFormName, setGoalFormName] = useState("");
  const [goalFormValue, setGoalFormValue] = useState("");
  const [goalFormTarget, setGoalFormTarget] = useState("");
  const [goalFormBusy, setGoalFormBusy] = useState(false);
  const [goalActionBusyId, setGoalActionBusyId] = useState<string | null>(null);
  const [contributingGoalId, setContributingGoalId] = useState<string | null>(
    null,
  );
  const [contributeAmountInput, setContributeAmountInput] = useState("");
  const [contributeBusy, setContributeBusy] = useState(false);

  const refreshGoals = useCallback(async () => {
    if (!user) return;
    try {
      setGoals(await getSavingsGoals());
    } catch {
      // Bank sync isn't configured, or nothing's connected yet - leave the
      // list empty rather than erroring the page.
    }
  }, [user]);

  useEffect(() => {
    refreshGoals();
  }, [refreshGoals]);

  function openAddGoalForm() {
    setGoalFormOpen("add");
    setGoalFormName("");
    setGoalFormValue("");
    setGoalFormTarget("");
  }

  function openEditGoalForm(goal: SavingsGoal) {
    setGoalFormOpen(goal.id);
    setGoalFormName(goal.name);
    setGoalFormValue(goal.value);
    setGoalFormTarget(goal.target ?? "");
  }

  async function handleSubmitGoalForm() {
    const value = parseFloat(goalFormValue);
    if (Number.isNaN(value) || value < 0) {
      toast.error("Enter a valid amount");
      return;
    }
    const name = goalFormName.trim();
    if (name === "") {
      toast.error("Give this goal a name");
      return;
    }
    let target: number | undefined;
    if (goalFormTarget.trim() !== "") {
      target = parseFloat(goalFormTarget);
      if (Number.isNaN(target) || target < 0) {
        toast.error("Enter a valid target");
        return;
      }
    }
    setGoalFormBusy(true);
    try {
      const updated =
        goalFormOpen === "add"
          ? await createSavingsGoal({ name, value, target })
          : await updateSavingsGoal(goalFormOpen!, { name, value, target });
      setGoals(updated);
      setGoalFormOpen(null);
      toast.success("Savings goal saved");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Couldn't save savings goal",
      );
    } finally {
      setGoalFormBusy(false);
    }
  }

  async function handleDeleteGoal(goal: SavingsGoal) {
    if (
      !(await confirm({
        title: `Delete ${goal.name}?`,
        description: "This can't be undone.",
        confirmLabel: "Delete",
        destructive: true,
      }))
    )
      return;
    setGoalActionBusyId(goal.id);
    try {
      setGoals(await deleteSavingsGoal(goal.id));
    } catch {
      toast.error("Couldn't delete");
    } finally {
      setGoalActionBusyId(null);
    }
  }

  // Restarts an active goal's schedule from now and clears accumulated
  // contributions - confirmed like handleDisconnect below, since it
  // discards real accrued progress.
  async function handleResetGoal(goal: SavingsGoal) {
    if (
      !(await confirm({
        title: "Reset this goal?",
        description:
          "This clears what's accrued so far and starts the schedule fresh from today.",
        confirmLabel: "Reset",
        destructive: true,
      }))
    )
      return;
    setGoalActionBusyId(goal.id);
    try {
      setGoals(await resetSavingsGoal(goal.id));
      toast.success("Goal reset");
    } catch {
      toast.error("Couldn't reset goal");
    } finally {
      setGoalActionBusyId(null);
    }
  }

  async function handleContribute(goalId: string) {
    const amount = parseFloat(contributeAmountInput);
    if (Number.isNaN(amount) || amount <= 0) {
      toast.error("Enter a valid amount");
      return;
    }
    setContributeBusy(true);
    try {
      setGoals(await contributeSavingsGoal(goalId, amount));
      setContributingGoalId(null);
      toast.success("Contribution added");
    } catch {
      toast.error("Couldn't add contribution");
    } finally {
      setContributeBusy(false);
    }
  }

  // Shared by both "add" and "edit" - only one of either is ever open at a
  // time (see goalFormOpen), so one set of fields covers both instead of
  // two near-identical forms.
  function renderGoalForm() {
    return (
      <div className="flex flex-col gap-2 rounded-md border border-dashed border-border p-2.5">
        <input
          value={goalFormName}
          onChange={(e) => setGoalFormName(e.target.value)}
          placeholder="Name (e.g. iPhone, Car, Emergency fund)"
          className="h-8 rounded-md border border-border bg-card px-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
        />

        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min={0}
            step="0.01"
            value={goalFormValue}
            onChange={(e) => setGoalFormValue(e.target.value)}
            placeholder="Monthly amount"
            className="h-8 w-full rounded-md border border-border bg-card px-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
          />
          <input
            type="number"
            min={0}
            step="0.01"
            value={goalFormTarget}
            onChange={(e) => setGoalFormTarget(e.target.value)}
            placeholder="Target (optional)"
            className="h-8 w-full rounded-md border border-border bg-card px-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
          />
        </div>

        <p className="text-[11px] text-muted-foreground">
          {goalFormTarget.trim()
            ? "Sets aside the monthly amount starting this month, then every month after, until it reaches your target — set the target equal to the amount to reserve it all immediately, or leave it higher to build up over time."
            : "Sets aside the monthly amount starting this month, then every month after — it adds up over time, with no cap."}
        </p>

        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={handleSubmitGoalForm}
            disabled={goalFormBusy}
          >
            {goalFormBusy && <Loader2 className="size-3.5 animate-spin" />}
            Save
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setGoalFormOpen(null)}
          >
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  const [categorizationOptIn, setCategorizationOptIn] = useState(true);
  const [savingCategorizationOptIn, setSavingCategorizationOptIn] =
    useState(false);
  const categorizationCheckboxDisabled = savingCategorizationOptIn || !user;

  useEffect(() => {
    if (!user) return;
    setCategorizationOptIn(user.share_categorization_corrections);
  }, [user]);

  async function handleCategorizationOptInChange(checked: boolean) {
    const previous = categorizationOptIn;
    setCategorizationOptIn(checked);
    setSavingCategorizationOptIn(true);
    try {
      await updateCategorizationOptIn(checked);
      await refresh();
    } catch {
      toast.error("Couldn't update this setting");
      setCategorizationOptIn(previous);
    } finally {
      setSavingCategorizationOptIn(false);
    }
  }

  const [bankTiles, setBankTiles] = useState<PolandBankTile[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [connectingName, setConnectingName] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    if (!user) return;
    setStatusLoading(true);
    try {
      const { connections, sync } = await getBankStatus();
      setConnections(connections ?? []);
      setSyncStatus(sync ?? null);
      setTransactions(connections?.length ? await getBankTransactions() : []);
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
      // A newly connected account has never been synced, so this is
      // allowed through the backend's once-a-day throttle regardless of
      // any earlier sync today - see syncCooldownStatus in server/bank.go.
      handleSync();
    } else if (bank === "denied") {
      toast.info("Bank connection cancelled");
    } else if (bank === "error") {
      toast.error("Couldn't connect to your bank");
    }
    router.replace("/settings");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, router, refreshStatus]);

  // Keeps the "next sync available in..." hint counting down live without
  // re-polling the backend - no date library or countdown pattern already
  // exists in this codebase to reuse, so this is a minimal hand-rolled tick.
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    if (!syncStatus?.next_sync_at) return;
    const id = setInterval(() => setNowTick(Date.now()), 60_000);
    return () => clearInterval(id);
  }, [syncStatus?.next_sync_at]);

  const canSyncNow =
    !syncStatus?.next_sync_at ||
    new Date(syncStatus.next_sync_at).getTime() <= nowTick;

  function formatRemaining(nextSyncAt: string): string {
    const ms = new Date(nextSyncAt).getTime() - nowTick;
    if (ms <= 0) return "now";
    const totalMinutes = Math.ceil(ms / 60_000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
  }

  // Poland-only for now, per product decision - no cross-country search UI
  // yet, so we just load Poland's ASPSPs (including the sandbox's Mock PL)
  // as soon as the connect section is visible.
  useEffect(() => {
    if (!user || connections.length > 0) return;
    setSearching(true);
    listASPSPs("PL")
      .then((aspsps) => setBankTiles(matchPolandBanks(aspsps)))
      .catch(() => {
        toast.error("Couldn't reach the bank directory");
        setBankTiles([]);
      })
      .finally(() => setSearching(false));
  }, [user, connections.length]);

  async function handleConnect(tile: PolandBankTile) {
    if (!user || !tile.aspsp) return;
    setConnectingName(tile.bank.name);
    try {
      const { url } = await connectBank(tile.aspsp.name, tile.aspsp.country);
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
      const { new_transactions, recategorized } = await syncBank();
      const parts: string[] = [];
      if (new_transactions > 0) {
        parts.push(
          `Pulled ${new_transactions} new transaction${new_transactions === 1 ? "" : "s"}`,
        );
      }
      if (recategorized > 0) {
        parts.push(`recategorized ${recategorized}`);
      }
      toast.success(parts.length > 0 ? parts.join(", ") : "Already up to date");
      if (new_transactions > 0) {
        setPaymentSeriesRefresh((n) => n + 1);
      }
      // Refreshes syncStatus too, so the cooldown hint/disabled state is
      // current immediately after this sync (manual or automatic).
      await refreshStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  async function handleDisconnect(connectionId: string) {
    if (
      !(await confirm({
        title: "Sign out of this bank connection?",
        description:
          "This deletes its synced transactions too - you'll need to reconnect and sync again to get them back.",
        confirmLabel: "Disconnect",
        destructive: true,
      }))
    )
      return;
    setDisconnectingId(connectionId);
    try {
      await disconnectBank(connectionId);
      await refreshStatus();
      toast.success("Bank disconnected");
    } catch {
      toast.error("Couldn't disconnect bank");
    } finally {
      setDisconnectingId(null);
    }
  }

  const hasConnection = connections.length > 0;

  // relorum has no FX conversion (confirmed: nothing in the app sums or
  // displays a transaction in anything but its own recorded currency), so
  // once a bank account is connected its currency is the only one that can
  // be correct here. Only lock when every connected account agrees - a
  // genuine multi-currency connection needs real conversion support before
  // this can be enforced, not a silent pick of one.
  const bankCurrencies = useMemo(
    () =>
      Array.from(
        new Set(connections.flatMap((c) => c.accounts.map((a) => a.currency))),
      ),
    [connections],
  );
  const lockedCurrency = bankCurrencies.length === 1 ? bankCurrencies[0] : null;

  useEffect(() => {
    if (!lockedCurrency || !user || user.currency === lockedCurrency) return;
    updateCurrency(lockedCurrency)
      .then(refresh)
      .catch(() => {});
  }, [lockedCurrency, user, refresh]);

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      {confirmDialog}
      <div className="flex shrink-0 items-center justify-between border-b border-border bg-surface/80 px-6 py-4 backdrop-blur-xl">
        <h1 className="text-[18px] font-medium tracking-tight text-foreground">
          Settings
        </h1>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-2xl p-6 animate-fade-in">
          <section className="mb-10 last:mb-0">
            <h2 className="mb-3 text-[11px] font-medium uppercase tracking-widest text-faint">
              Account
            </h2>
            <div className="flex flex-col gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <UserIcon className="size-4 text-muted-foreground" />
                    Profile
                  </CardTitle>
                  {user?.email && (
                    <CardDescription className="flex items-center gap-1.5">
                      <Mail className="size-3.5 text-faint" />
                      {user.email}
                    </CardDescription>
                  )}
                  <CardAction>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleSignOut}
                      disabled={signingOut}
                    >
                      {signingOut ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <LogOut className="size-3.5" />
                      )}
                      Sign out
                    </Button>
                  </CardAction>
                </CardHeader>
              </Card>
            </div>
          </section>

          <section className="mb-10 last:mb-0">
            <h2 className="mb-3 text-[11px] font-medium uppercase tracking-widest text-faint">
              Preferences
            </h2>
            <div className="flex flex-col gap-6">
              <Card>
                <CardHeader>
                  <CardTitle>Regional</CardTitle>
                  <CardDescription>
                    Currency sets what item prices are shown and totaled in
                    throughout the app. Country is used to work out your local
                    calendar day for recurring-item predictions.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4 sm:flex-row">
                  <label className="flex flex-1 flex-col gap-1.5 text-[13px]">
                    <span className="text-muted-foreground">Country</span>
                    <select
                      value={user?.country ?? ""}
                      onChange={(e) => handleCountryChange(e.target.value)}
                      disabled={savingCountry}
                      className="w-full rounded-md border border-border bg-card px-3 py-2 text-foreground focus:border-accent focus:outline-none disabled:opacity-60"
                    >
                      {COUNTRIES.map((c) => (
                        <option
                          key={c.code}
                          value={c.code}
                          className="bg-popover"
                        >
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <span className="text-[11px] text-faint">
                      Sets your local calendar day for recurring predictions.
                    </span>
                  </label>
                  <label className="flex flex-1 flex-col gap-1.5 text-[13px]">
                    <span className="text-muted-foreground">Currency</span>
                    <select
                      value={lockedCurrency ?? user?.currency ?? "USD"}
                      onChange={(e) => handleCurrencyChange(e.target.value)}
                      disabled={savingCurrency || !!lockedCurrency}
                      className="w-full rounded-md border border-border bg-card px-3 py-2 text-foreground focus:border-accent focus:outline-none disabled:opacity-60"
                    >
                      {CURRENCIES.map((c) => (
                        <option
                          key={c.code}
                          value={c.code}
                          className="bg-popover"
                        >
                          {c.label} ({c.code})
                        </option>
                      ))}
                    </select>
                    <span className="text-[11px] text-faint">
                      {lockedCurrency
                        ? `Locked to ${lockedCurrency} - your connected bank account's own currency.`
                        : "Item prices are shown and totaled in this currency."}
                    </span>
                  </label>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Tag className="size-4 text-muted-foreground" />
                    Help improve categorization
                  </CardTitle>
                  <CardDescription>
                    Shares the merchant name and category you pick when you
                    manually correct a transaction on the Expenses page — never
                    amounts — to help improve auto-categorization.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <label className="flex items-center gap-2 text-[13px] text-foreground">
                    <input
                      type="checkbox"
                      checked={categorizationOptIn}
                      disabled={categorizationCheckboxDisabled}
                      onChange={(e) =>
                        handleCategorizationOptInChange(e.target.checked)
                      }
                      className="size-4 rounded border-border accent-accent disabled:opacity-60"
                      // Same Firefox-only hydration mismatch as the Re-categorize
                      // button in expenses-app.tsx: Firefox restores a form
                      // control's disabled/focus DOM state from the previous page
                      // load across a refresh, racing ahead of the fresh SSR
                      // markup - harmless, not caused by our own state timing.
                      suppressHydrationWarning
                    />
                    Share my category corrections
                  </label>
                </CardContent>
              </Card>
            </div>
          </section>

          <section className="mb-10 last:mb-0">
            <h2 className="mb-3 text-[11px] font-medium uppercase tracking-widest text-faint">
              Money
            </h2>
            <div className="flex flex-col gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Landmark className="size-4 text-muted-foreground" />
                    Bank connection
                  </CardTitle>
                  <CardDescription>
                    Connect your bank to pull in recent transactions
                    automatically, via Enable Banking (a licensed PSD2 provider
                    — we never see your bank login).
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  {statusLoading ? (
                    <BankConnectionSkeleton />
                  ) : hasConnection ? (
                    <div className="flex flex-col gap-4 animate-fade-in">
                      <div className="flex flex-col gap-3">
                        {connections.map((conn) => (
                          <div
                            key={conn.id}
                            className="flex items-start justify-between gap-3 rounded-lg bg-raised p-3 text-[13px]"
                          >
                            <div>
                              <div className="font-medium text-foreground">
                                {conn.aspsp_name}
                              </div>
                              <ul className="mt-1 flex flex-col gap-0.5 text-muted-foreground">
                                {conn.accounts.map((acc) => (
                                  <li key={acc.id}>
                                    {acc.name || acc.iban || "Account"}{" "}
                                    {acc.currency && (
                                      <span className="text-faint">
                                        · {acc.currency}
                                      </span>
                                    )}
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
                        <div className="flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={handleSync}
                            disabled={syncing || !user || !canSyncNow}
                            className="self-start"
                          >
                            {syncing ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="size-3.5" />
                            )}
                            Sync transactions
                          </Button>
                          {!syncing &&
                            !canSyncNow &&
                            syncStatus?.next_sync_at && (
                              <p className="text-[12px] text-faint">
                                Next sync available in{" "}
                                {formatRemaining(syncStatus.next_sync_at)}
                              </p>
                            )}
                        </div>
                      </div>

                      <PaymentSeriesSuggestions
                        refreshSignal={paymentSeriesRefresh}
                      />

                      <div className="flex flex-col gap-3 border-t border-border pt-4">
                        <div className="flex items-center justify-between">
                          <h3 className="text-[13px] font-medium text-foreground">
                            Recent transactions
                          </h3>
                          {transactions.length > 0 && (
                            <div className="flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() =>
                                  downloadTransactions(transactions)
                                }
                                aria-label="Download transactions"
                                title="Download as JSON - already loaded, no request sent"
                              >
                                <Download className="size-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => setShowTransactions((v) => !v)}
                                aria-label={
                                  showTransactions
                                    ? "Hide transactions"
                                    : "Show transactions"
                                }
                                aria-expanded={showTransactions}
                              >
                                {showTransactions ? (
                                  <ChevronUp className="size-3.5" />
                                ) : (
                                  <ChevronDown className="size-3.5" />
                                )}
                              </Button>
                            </div>
                          )}
                        </div>
                        {transactions.length === 0 ? (
                          <p className="text-[13px] text-muted-foreground">
                            No transactions yet — hit Sync above.
                          </p>
                        ) : (
                          showTransactions && (
                            <div className="overflow-x-auto">
                              <table className="w-full text-[13px]">
                                <tbody>
                                  {transactions.map((tx) => (
                                    <tr
                                      key={tx.id}
                                      className="last:[&_td]:border-b-0"
                                    >
                                      <td className="border-b border-border/50 py-1.5 pr-3 text-muted-foreground">
                                        {tx.booking_date ?? "—"}
                                      </td>
                                      <td className="border-b border-border/50 py-1.5 pr-3 text-foreground">
                                        <span
                                          className="block max-w-55 truncate"
                                          title={
                                            tx.counterparty_name ||
                                            tx.description ||
                                            "—"
                                          }
                                        >
                                          {tx.counterparty_name ||
                                            tx.description ||
                                            "—"}
                                        </span>
                                      </td>
                                      <td
                                        className={`border-b border-border/50 py-1.5 text-right tabular-nums ${
                                          tx.credit_debit === "DBIT"
                                            ? "text-foreground"
                                            : "text-type-consumable"
                                        }`}
                                      >
                                        {tx.credit_debit === "DBIT" ? "-" : "+"}
                                        {formatPrice(
                                          parseFloat(tx.amount),
                                          tx.currency,
                                        )}
                                      </td>
                                      <td
                                        className="border-b border-border/50 py-1.5 pl-3 text-right tabular-nums text-muted-foreground"
                                        title="Balance after this transaction"
                                      >
                                        {tx.balance_after_amount != null
                                          ? formatPrice(
                                              parseFloat(
                                                tx.balance_after_amount,
                                              ),
                                              tx.balance_after_currency ??
                                                tx.currency,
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
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      <p className="text-[12px] text-faint">Poland</p>

                      {searching ? (
                        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                          <Loader2 className="size-3.5 animate-spin" />
                          Loading banks…
                        </div>
                      ) : (
                        bankTiles !== null &&
                        (bankTiles.length === 0 ? (
                          <p className="text-[13px] text-muted-foreground">
                            No banks available.
                          </p>
                        ) : (
                          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                            {bankTiles.map((tile) => (
                              <li key={tile.bank.name}>
                                <button
                                  type="button"
                                  onClick={() => handleConnect(tile)}
                                  disabled={
                                    connectingName !== null || !tile.aspsp
                                  }
                                  className="flex w-full flex-col items-center gap-3 rounded-xl bg-raised p-4 text-center transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {/* Bank logos are only ever designed against a white background, so
                                    this swatch stays white in both app themes - a fixed box also
                                    absorbs each logo's own aspect ratio, keeping every tile in a
                                    row reading as the same visual weight instead of whichever
                                    logo happens to be wider or squarer. */}
                                  <span className="flex h-14 w-full items-center justify-center rounded-lg border border-black/5 bg-white p-2">
                                    <img
                                      src={tile.bank.logo}
                                      alt={tile.bank.name}
                                      className="max-h-10 max-w-full object-contain"
                                    />
                                  </span>
                                  <span className="text-[12px] font-medium text-foreground">
                                    {connectingName === tile.bank.name ? (
                                      <span className="flex items-center gap-1.5">
                                        <Loader2 className="size-3.5 animate-spin" />
                                        Connecting…
                                      </span>
                                    ) : (
                                      tile.bank.name
                                    )}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        ))
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <PiggyBank className="size-4 text-muted-foreground" />
                    Savings goals
                  </CardTitle>
                  <CardDescription>
                    Reserved from &quot;Safe to spend&quot; on the Expenses
                    page, so that number reflects money you actually want to
                    spend rather than everything left in the account.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  {statusLoading ? null : !hasConnection ? (
                    <p className="text-[13px] text-muted-foreground">
                      Connect a bank above to enable savings goals — they
                      reserve money out of your real balance, so there&apos;s
                      nothing to reserve from until one&apos;s connected.
                    </p>
                  ) : (
                    <>
                      {goals.length === 0 && goalFormOpen === null && (
                        <p className="text-[13px] text-muted-foreground">
                          No savings goals yet.
                        </p>
                      )}

                      {goals.length > 0 && (
                        <ul className="flex flex-col gap-2">
                          {goals.map((goal) => {
                            const reserve = parseFloat(goal.reserve);
                            const target = goal.target
                              ? parseFloat(goal.target)
                              : null;
                            return (
                              <li
                                key={goal.id}
                                className="rounded-md border border-border p-2.5"
                              >
                                {goalFormOpen === goal.id ? (
                                  renderGoalForm()
                                ) : (
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex min-w-0 items-center gap-2.5">
                                      {target != null && (
                                        <SavingsBattery
                                          reserve={reserve}
                                          target={target}
                                        />
                                      )}
                                      <div className="flex min-w-0 flex-col">
                                        <span className="truncate text-[13px] font-medium text-foreground">
                                          {goal.name}
                                        </span>
                                        <span className="text-[12px] text-muted-foreground">
                                          {formatPrice(reserve, user?.currency)}
                                          {target != null
                                            ? ` of ${formatPrice(target, user?.currency)}`
                                            : ""}{" "}
                                          reserved
                                        </span>
                                      </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1">
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => {
                                          setContributingGoalId(goal.id);
                                          setContributeAmountInput("");
                                        }}
                                      >
                                        Add
                                      </Button>
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => handleResetGoal(goal)}
                                        disabled={goalActionBusyId === goal.id}
                                      >
                                        Reset
                                      </Button>
                                      <button
                                        type="button"
                                        onClick={() => openEditGoalForm(goal)}
                                        aria-label="Edit"
                                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-raised hover:text-foreground"
                                      >
                                        <Pencil className="size-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteGoal(goal)}
                                        aria-label="Delete"
                                        disabled={goalActionBusyId === goal.id}
                                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-raised hover:text-destructive disabled:opacity-60"
                                      >
                                        <Trash2 className="size-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                )}

                                {contributingGoalId === goal.id && (
                                  <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2">
                                    <input
                                      type="number"
                                      min={0}
                                      step="0.01"
                                      placeholder="Amount"
                                      value={contributeAmountInput}
                                      onChange={(e) =>
                                        setContributeAmountInput(e.target.value)
                                      }
                                      disabled={contributeBusy}
                                      className="h-8 w-28 rounded-md border border-border bg-card px-2 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none disabled:opacity-60"
                                    />
                                    <Button
                                      size="sm"
                                      onClick={() => handleContribute(goal.id)}
                                      disabled={contributeBusy}
                                    >
                                      {contributeBusy && (
                                        <Loader2 className="size-3.5 animate-spin" />
                                      )}
                                      Add
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() =>
                                        setContributingGoalId(null)
                                      }
                                    >
                                      Cancel
                                    </Button>
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}

                      {goalFormOpen === "add" ? (
                        renderGoalForm()
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={openAddGoalForm}
                          className="self-start"
                        >
                          Add goal
                        </Button>
                      )}
                    </>
                  )}
                </CardContent>
              </Card>
            </div>
          </section>

          {user?.is_admin && (
            <section className="mb-10 last:mb-0">
              <h2 className="mb-3 text-[11px] font-medium uppercase tracking-widest text-faint">
                Admin
              </h2>
              <div className="flex flex-col gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <ShieldCheck className="size-4 text-muted-foreground" />
                      Admin
                    </CardTitle>
                    <CardDescription>
                      Manage waitlist signups, merchant categorization rules,
                      reported transactions, and developer tools.
                    </CardDescription>
                    <CardAction>
                      <Button size="sm" onClick={() => router.push("/admin")}>
                        Open Admin Panel
                      </Button>
                    </CardAction>
                  </CardHeader>
                </Card>
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
