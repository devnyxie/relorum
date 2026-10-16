"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, Download, Loader2, MoreHorizontal, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { useAppState } from "@/lib/app-state";
import {
  connectBank,
  disconnectBank,
  downloadTransactions,
  getBankTransactions,
  type BankConnection,
  type BankTransaction,
  type PaymentSeries,
} from "@/lib/bank-api";
import { bankLogoFor } from "@/lib/bank-directory";
import { formatPrice, shortDate } from "@/lib/domain";
import { EDITABLE_CATEGORIES } from "@/lib/expense-categories";
import { useConfirm } from "@/lib/use-confirm";
import { usePaymentSeriesSuggestions } from "@/lib/use-payment-series-suggestions";
import { cn } from "@/lib/utils";
import { BankLogo, BankPicker } from "@/components/app/bank-picker";
import { FAILURE_MESSAGES } from "@/components/app/bank-sync-progress";
import { LoadError } from "@/components/app/load-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { SettingsSection } from "./settings-list";

// A consent this close to running out turns Renew into the primary action.
const RENEW_WITHIN_DAYS = 14;
const RECENT_SHOWN = 5;
const SUGGESTIONS_SHOWN = 3;
const PROVIDER_NOTE = "Connected through Enable Banking, a licensed PSD2 provider. We never see your bank login.";

export function BankSectionV2() {
  const { bankState, bankConnections, refreshBank } = useAppState();

  if (bankState === "loading") return <BankSkeleton />;
  if (bankState === "error") return <LoadError title="Couldn't load your banks" onRetry={refreshBank} />;
  if (bankState === "none") {
    return (
      <SettingsSection title="Connect a bank" footer={PROVIDER_NOTE}>
        <div className="@container">
          <BankPicker />
        </div>
      </SettingsSection>
    );
  }

  return (
    <div className="flex flex-col gap-8 animate-fade-in">
      <SettingsSection title="Banks" action={<AddBankButton />} footer={PROVIDER_NOTE}>
        {bankConnections.map((conn) => (
          <BankRow key={conn.id} connection={conn} />
        ))}
      </SettingsSection>
      <RecurringPaymentsSection />
      <RecentTransactionsSection />
    </div>
  );
}

function AddBankButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Plus />
        Add bank
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="xl">
          <DialogHeader>
            <DialogTitle>Add a bank</DialogTitle>
            <DialogClose>
              <X className="size-4" />
            </DialogClose>
          </DialogHeader>
          <DialogBody>
            <div className="@container">
              <BankPicker />
            </div>
          </DialogBody>
        </DialogContent>
      </Dialog>
    </>
  );
}

function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

const RELATIVE = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

function timeAgo(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 60) return RELATIVE.format(-Math.max(minutes, 0), "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return RELATIVE.format(-hours, "hour");
  return RELATIVE.format(-Math.round(hours / 24), "day");
}

function formatRemaining(ms: number): string {
  const totalMinutes = Math.ceil(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min`;
}

function maskedNumber(iban: string): string | null {
  const digits = iban.replace(/\s/g, "");
  return digits.length > 4 ? `•••• ${digits.slice(-4)}` : digits || null;
}

// Ticks once a minute while a cooldown is counting down.
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

function BankRow({ connection }: { connection: BankConnection }) {
  const { refreshBank, syncConnection, isConnectionSyncing } = useAppState();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState<"renew" | "disconnect" | null>(null);

  const nextSyncAt = connection.sync?.next_sync_at ?? null;
  const now = useNow(nextSyncAt !== null);
  const coolingMs = nextSyncAt ? new Date(nextSyncAt).getTime() - now : 0;
  const syncing = isConnectionSyncing(connection.id) || connection.sync?.run?.status === "running";
  const daysLeft = connection.valid_until ? daysUntil(connection.valid_until) : null;
  const expired = daysLeft !== null && daysLeft <= 0;
  const renewDue = daysLeft !== null && daysLeft <= RENEW_WITHIN_DAYS;

  async function renew() {
    setBusy("renew");
    try {
      const { url } = await connectBank(connection.aspsp_name, connection.aspsp_country);
      window.location.assign(url);
    } catch {
      toast.error("Couldn't start renewing access");
      setBusy(null);
    }
  }

  async function disconnect() {
    const ok = await confirm({
      title: `Disconnect ${connection.aspsp_name}?`,
      description: "This deletes its synced transactions too. You'll need to reconnect and sync again to get them back.",
      confirmLabel: "Disconnect",
      destructive: true,
    });
    if (!ok) return;
    setBusy("disconnect");
    try {
      await disconnectBank(connection.id);
      await refreshBank();
      toast.success(`${connection.aspsp_name} disconnected`);
    } catch {
      toast.error("Couldn't disconnect bank");
      setBusy(null);
    }
  }

  return (
    <div className="flex gap-3">
      {dialog}
      <BankLogo logo={bankLogoFor(connection.aspsp_name, connection.aspsp_country)} size="row" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <span className="truncate text-footnote font-medium text-foreground">{connection.aspsp_name}</span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => syncConnection(connection.id)}
              disabled={syncing || coolingMs > 0 || expired || busy !== null}
            >
              {syncing && <Loader2 className="animate-spin" />}
              Sync
            </Button>
            <Button variant={renewDue ? "default" : "outline"} size="sm" onClick={renew} disabled={busy !== null}>
              {busy === "renew" && <Loader2 className="animate-spin" />}
              Renew
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="ghost" size="icon-sm" aria-label={`More for ${connection.aspsp_name}`} />}
              >
                <MoreHorizontal />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem variant="destructive" onClick={disconnect}>
                  Disconnect
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {connection.accounts.length > 0 && (
          <ul className="flex flex-col gap-1">
            {connection.accounts.map((acc) => (
              <li key={acc.id} className="flex items-baseline justify-between gap-4 text-footnote">
                <span className="truncate text-muted-foreground">{acc.name || "Account"}</span>
                <span className="shrink-0 text-caption tabular-nums text-faint">
                  {maskedNumber(acc.iban ?? "")} {acc.currency}
                </span>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-caption">
          <SyncStatus connection={connection} syncing={syncing} coolingMs={coolingMs} />
          {daysLeft !== null && (
            <span
              className={cn(
                expired ? "text-destructive" : renewDue ? "text-amber-500 dark:text-amber-400" : "text-muted-foreground",
              )}
            >
              {expired
                ? "Access expired. Renew to keep syncing."
                : renewDue
                  ? `Access ends in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}`
                  : `Access until ${formatDate(connection.valid_until!)}`}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function SyncStatus({
  connection,
  syncing,
  coolingMs,
}: {
  connection: BankConnection;
  syncing: boolean;
  coolingMs: number;
}) {
  if (syncing) return <span className="text-muted-foreground">Syncing…</span>;
  const run = connection.sync?.run;
  if (run?.status === "failed") {
    return <span className="text-destructive">{FAILURE_MESSAGES[run.failure ?? "internal"]}</span>;
  }
  const synced = run?.finished_at ? `Synced ${timeAgo(run.finished_at)}` : "Not synced yet";
  return (
    <span className="text-muted-foreground">
      {synced}
      {coolingMs > 0 && `, next sync in ${formatRemaining(coolingMs)}`}
    </span>
  );
}

function RecurringPaymentsSection() {
  const { bankSyncCount } = useAppState();
  const feed = usePaymentSeriesSuggestions(bankSyncCount);
  const [showDismissed, setShowDismissed] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [categorizingId, setCategorizingId] = useState<string | null>(null);

  if (feed.loading) {
    return (
      <SettingsSection title="Recurring payments we noticed">
        <Skeleton className="h-10 w-full" />
      </SettingsSection>
    );
  }
  if (feed.suggestions.length === 0 && feed.dismissed.length === 0) return null;

  return (
    <SettingsSection
      title="Recurring payments we noticed"
      description="Track one as an item, or just give its transactions a name and category."
    >
      {(showAll ? feed.suggestions : feed.suggestions.slice(0, SUGGESTIONS_SHOWN)).map((s) =>
        categorizingId === s.id ? (
          <CategorizeForm
            key={s.id}
            series={s}
            busy={feed.busyId === s.id}
            onCancel={() => setCategorizingId(null)}
            onSave={async (input) => {
              if (await feed.categorize(s.id, input)) setCategorizingId(null);
            }}
          />
        ) : (
          <div key={s.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <SeriesSummary series={s} />
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="outline" onClick={() => feed.track(s.id)}>
                Track
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setCategorizingId(s.id)}>
                Categorize
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`Dismiss ${s.displayName}`}
                onClick={() => feed.dismiss(s.id)}
                disabled={feed.busyId === s.id}
                className="text-muted-foreground"
              >
                <X />
              </Button>
            </div>
          </div>
        ),
      )}
      {feed.suggestions.length > SUGGESTIONS_SHOWN && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="flex items-center justify-center gap-1 py-2.5! text-caption text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronDown className={cn("size-3.5 transition-transform", showAll && "rotate-180")} />
          {showAll ? "Show fewer" : `Show ${feed.suggestions.length - SUGGESTIONS_SHOWN} more`}
        </button>
      )}
      {feed.dismissed.length > 0 && (
        <div className="flex flex-col gap-3 py-3!">
          <button
            type="button"
            onClick={() => setShowDismissed((v) => !v)}
            aria-expanded={showDismissed}
            className="flex items-center gap-1 self-start text-caption text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronDown className={cn("size-3.5 transition-transform", !showDismissed && "-rotate-90")} />
            {feed.dismissed.length} dismissed
          </button>
          {showDismissed &&
            feed.dismissed.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-4">
                <SeriesSummary series={s} muted />
                <Button size="sm" variant="ghost" onClick={() => feed.restore(s.id)} disabled={feed.busyId === s.id}>
                  Restore
                </Button>
              </div>
            ))}
        </div>
      )}
    </SettingsSection>
  );
}

function SeriesSummary({ series, muted }: { series: PaymentSeries; muted?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className={cn("truncate text-footnote", muted ? "text-muted-foreground" : "text-foreground")}>
        {series.displayName}
      </span>
      <span className="text-caption tabular-nums text-muted-foreground">
        {series.amountVaries ? "~" : ""}
        {formatPrice(series.amountMean, series.currency)}, {series.occurrenceCount}× from {shortDate(series.firstSeen)} to{" "}
        {shortDate(series.lastSeen)}
      </span>
    </div>
  );
}

function CategorizeForm({
  series,
  busy,
  onCancel,
  onSave,
}: {
  series: PaymentSeries;
  busy: boolean;
  onCancel: () => void;
  onSave: (input: { category: string; cleanName?: string }) => void;
}) {
  const [name, setName] = useState(series.displayName);
  const [category, setCategory] = useState(
    EDITABLE_CATEGORIES.includes(series.category as (typeof EDITABLE_CATEGORIES)[number]) ? series.category : "",
  );
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ category, cleanName: name.trim() || undefined });
      }}
    >
      <SeriesSummary series={series} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-caption text-muted-foreground">
          Name
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rent" />
        </label>
        <label className="flex flex-col gap-1.5 text-caption text-muted-foreground">
          Category
          <NativeSelect className="w-full" value={category} onChange={(e) => setCategory(e.target.value)}>
            <NativeSelectOption value="">Choose a category</NativeSelectOption>
            {EDITABLE_CATEGORIES.map((c) => (
              <NativeSelectOption key={c} value={c}>
                {c}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={busy || !category}>
          {busy && <Loader2 className="animate-spin" />}
          Apply to all
        </Button>
      </div>
    </form>
  );
}

function RecentTransactionsSection() {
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

  if (transactions === null) {
    return (
      <SettingsSection title="Recent transactions" action={action}>
        <Skeleton className="h-10 w-full" />
      </SettingsSection>
    );
  }

  const shown = showAll ? transactions : transactions.slice(0, RECENT_SHOWN);
  return (
    <SettingsSection title="Recent transactions" action={action}>
      {transactions.length === 0 ? (
        <p className="text-footnote text-muted-foreground">No transactions yet. Sync a bank to pull them in.</p>
      ) : (
        <>
          {shown.map((tx) => {
            const debit = tx.credit_debit === "DBIT";
            return (
              <div key={tx.id} className="flex items-center justify-between gap-4 py-3!">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-footnote text-foreground">
                    {tx.counterparty_name || tx.description || "Unknown"}
                  </span>
                  <span className="text-caption text-muted-foreground">
                    {tx.booking_date ? shortDate(tx.booking_date) : "Pending"}
                    {multipleAccounts && tx.account_name ? `, ${tx.account_name}` : ""}
                  </span>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
                  <span className={cn("text-footnote", debit ? "text-foreground" : "text-type-consumable")}>
                    {debit ? "-" : "+"}
                    {formatPrice(parseFloat(tx.amount), tx.currency)}
                  </span>
                  {tx.balance_after_amount != null && (
                    <span className="text-caption text-faint" title="Balance after this transaction">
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

function BankSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2.5">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-28 w-full rounded-xl" />
      </div>
      <div className="flex flex-col gap-2.5">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    </div>
  );
}
