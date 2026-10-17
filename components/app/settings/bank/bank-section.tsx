"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronDown, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { BankPicker } from "@/components/app/bank-picker";
import { LoadError } from "@/components/app/load-error";
import { recategorizeWithProgress } from "@/components/app/recategorize-progress";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SettingsRow, SettingsSection } from "../settings-list";
import { BankRow } from "./bank-row";
import { RecentTransactionsSection } from "./recent-transactions";
import { RecurringPaymentsSection } from "./recurring-payments";

// What the connect callback's redirect reports. The first sync is already
// running on the server by then; the shared bank status follows it.
const CONNECT_RESULTS: Record<string, () => void> = {
  connected: () => toast.success("Bank connected", { id: "bank-result" }),
  denied: () => toast.info("Bank connection cancelled", { id: "bank-result" }),
  error: () => toast.error("Couldn't connect to your bank", { id: "bank-result" }),
};

export function BankSection() {
  const { bankState, bankConnections, refreshBank } = useAppState();
  useConnectResult();

  if (bankState === "loading") return <BankSkeleton />;
  if (bankState === "error") return <LoadError title="Couldn't load your banks" onRetry={refreshBank} />;

  return (
    <div className="flex flex-col gap-8 animate-fade-in">
      {bankState === "none" ? (
        <SettingsSection
          title="Connect a bank"
          description="Pull in your transactions automatically. Recurring payments and spending show up on their own."
        >
          <BankPicker />
        </SettingsSection>
      ) : (
        <>
          <SettingsSection title={bankConnections.length === 1 ? "Bank" : "Banks"}>
            {bankConnections.map((conn) => (
              <BankRow key={conn.id} connection={conn} />
            ))}
            <AddAnotherBank />
          </SettingsSection>
          <RecurringPaymentsSection />
          <RecentTransactionsSection />
          <MaintenanceSection />
        </>
      )}
      <p className="px-1 text-caption leading-relaxed text-faint">
        Connected through Enable Banking, a licensed PSD2 provider. We never see your bank login.
      </p>
    </div>
  );
}

// The consent redirect lands back here with ?bank=...; consumed first, so a
// re-run or remount finds nothing left to act on.
function useConnectResult() {
  const { refresh } = useAuth();
  const { refreshBank } = useAppState();
  const result = useSearchParams().get("bank");
  useEffect(() => {
    if (!result) return;
    window.history.replaceState(null, "", window.location.pathname);
    CONNECT_RESULTS[result]?.();
    if (result === "connected") {
      refreshBank();
      // The server aligns the user's currency with the bank's on connect.
      refresh();
    }
  }, [result, refreshBank, refresh]);
}

// Same picker as a first connection, opened in place - no extra window.
function AddAnotherBank() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-2 self-start text-footnote font-medium text-accent outline-none transition-opacity hover:opacity-80 focus-visible:underline"
      >
        <Plus className="size-4" aria-hidden />
        Add another bank
        <ChevronDown className={cn("size-3.5 transition-transform", !open && "-rotate-90")} aria-hidden />
      </button>
      {open && <BankPicker />}
    </div>
  );
}

function MaintenanceSection() {
  const [running, setRunning] = useState(false);
  return (
    <SettingsSection title="Maintenance">
      <SettingsRow
        label="Re-categorize transactions"
        description="Runs every transaction through categorization again. Categories you set yourself stay."
      >
        <Button
          variant="outline"
          size="sm"
          disabled={running}
          onClick={async () => {
            setRunning(true);
            await recategorizeWithProgress();
            setRunning(false);
          }}
        >
          {running && <Loader2 className="animate-spin" />}
          Re-categorize
        </Button>
      </SettingsRow>
    </SettingsSection>
  );
}

function BankSkeleton() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2.5">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-36 w-full rounded-xl" />
      </div>
      <div className="flex flex-col gap-2.5">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    </div>
  );
}
