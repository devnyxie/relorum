"use client";

import { useEffect, useState } from "react";
import { FileUp, KeyRound, Loader2, LogOut, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useAppState } from "@/lib/app-state";
import { bankLabel, connectBank, disconnectBank, renameBank, type BankConnection } from "@/lib/bank-api";
import { bankLogoFor } from "@/lib/bank-directory";
import { useConfirm } from "@/lib/use-confirm";
import { cn } from "@/lib/utils";
import { ActionMenu } from "@/components/app/action-menu";
import { AutosaveText } from "@/components/app/autosave-field";
import { BankLogo } from "@/components/app/bank-picker";
import { FAILURE_MESSAGES } from "@/components/app/bank-sync-progress";
import { StatementImportDialog } from "@/components/app/statement-import-dialog";
import { Button } from "@/components/ui/button";

// Consent this close to running out asks for a renewal.
const RENEW_WITHIN_DAYS = 14;

function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}

function formatRemaining(ms: number): string {
  const totalMinutes = Math.ceil(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function maskedNumber(iban: string): string | null {
  const digits = iban.replace(/\s/g, "");
  return digits.length > 4 ? `•••• ${digits.slice(-4)}` : digits || null;
}

// Ticks once a minute while a cooldown counts down.
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

// One connected bank. Sync is the only button on the row; renewing shows up
// only when consent is close to ending, and everything rarer sits in ⋯.
export function BankRow({ connection }: { connection: BankConnection }) {
  const { refreshBank, syncConnection, isConnectionSyncing } = useAppState();
  const { confirm, dialog } = useConfirm();
  const [renewing, setRenewing] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const nextSyncAt = connection.sync?.next_sync_at ?? null;
  const now = useNow(nextSyncAt !== null);
  const coolingMs = nextSyncAt ? new Date(nextSyncAt).getTime() - now : 0;
  const syncing = isConnectionSyncing(connection.id) || connection.sync?.run?.status === "running";
  const failure = connection.sync?.run?.status === "failed" ? FAILURE_MESSAGES[connection.sync.run.failure ?? "internal"] : null;
  const daysLeft = connection.valid_until ? daysUntil(connection.valid_until) : null;
  const expired = daysLeft !== null && daysLeft <= 0;
  const renewDue = daysLeft !== null && daysLeft <= RENEW_WITHIN_DAYS;

  async function renew() {
    setRenewing(true);
    try {
      const { url } = await connectBank(connection.aspsp_name, connection.aspsp_country);
      window.location.assign(url);
    } catch {
      toast.error("Couldn't start renewing access");
      setRenewing(false);
    }
  }

  const label = bankLabel(connection);

  async function disconnect() {
    const ok = await confirm({
      title: `Disconnect ${label}?`,
      description:
        "This deletes its synced transactions too, with any notes you wrote on them. Reconnect and sync to get the transactions back; its accounts and the bills your items follow stay.",
      confirmLabel: "Disconnect",
      destructive: true,
    });
    if (!ok) return;
    try {
      await disconnectBank(connection.id);
      await refreshBank();
      toast.success(`${label} disconnected`);
    } catch {
      toast.error("Couldn't disconnect bank");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {dialog}
      <div className="flex items-start gap-4">
        <BankLogo logo={bankLogoFor(connection.aspsp_name, connection.aspsp_country)} size="banner" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            {/* The user's own name for the bank, so two banks (or two
                people's) are told apart in tabs and payees. */}
            <span className="flex min-w-0 flex-1 flex-col">
              <AutosaveText
                appearance="plain"
                value={label}
                // Empty (or the bank's own name) goes back to the bank's.
                parse={(raw) => raw.trim().slice(0, 40)}
                onSave={(next) => renameBank(connection.id, next === connection.aspsp_name ? "" : next).then(refreshBank)}
                placeholder={connection.aspsp_name}
                ariaLabel={`Rename ${label}`}
                className="-ml-2 truncate text-callout font-medium text-foreground"
              />
              {connection.name && <span className="truncate text-caption text-faint">{connection.aspsp_name}</span>}
            </span>
            <ActionMenu
              title={label}
              actions={[
                { label: "Renew access", icon: KeyRound, onSelect: renew, disabled: renewing },
                { label: "Import a statement", icon: FileUp, onSelect: () => setImportOpen(true), badge: "Soon" },
                { label: "Disconnect", icon: LogOut, onSelect: disconnect, destructive: true },
              ]}
            />
          </div>
          <ul className="flex flex-col gap-0.5">
            {connection.accounts.map((acc) => (
              <li key={acc.id} className="flex items-baseline justify-between gap-4 text-footnote">
                <span className="truncate text-muted-foreground">{acc.name || "Account"}</span>
                <span className="shrink-0 text-caption tabular-nums text-faint">
                  {maskedNumber(acc.iban ?? "")} {acc.currency}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {renewDue && (
        <div
          className={cn(
            "flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-footnote",
            expired ? "bg-destructive/10 text-destructive" : "bg-amber-500/10 text-amber-400",
          )}
        >
          <span>
            {expired
              ? "Access expired. Renew to keep syncing."
              : `Access ends in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}.`}
          </span>
          <Button size="sm" variant={expired ? "default" : "outline"} onClick={renew} disabled={renewing}>
            {renewing && <Loader2 className="animate-spin" />}
            Renew
          </Button>
        </div>
      )}

      {!expired && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-caption">
          {syncing ? (
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              Syncing…
            </span>
          ) : coolingMs > 0 ? (
            <span className="text-muted-foreground">Next sync in {formatRemaining(coolingMs)}</span>
          ) : (
            <Button variant="outline" size="sm" onClick={() => syncConnection(connection.id)}>
              <RefreshCw />
              Sync now
            </Button>
          )}
          {failure && !syncing && <span className="text-destructive">{failure}</span>}
        </div>
      )}

      <StatementImportDialog open={importOpen} onOpenChange={setImportOpen} />
    </div>
  );
}
