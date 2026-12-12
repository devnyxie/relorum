"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useAppState } from "@/lib/app-state";
import { useBankConnectResult } from "@/lib/use-bank-connect-result";
import { AddAnotherBank, BankPicker } from "@/components/app/bank-picker";
import { IncomeSetup } from "@/components/app/income-setup";
import { LoadError } from "@/components/app/load-error";
import { recategorizeWithProgress } from "@/components/app/recategorize-progress";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SettingsRow, SettingsSection } from "../settings-list";
import { BankRow } from "./bank-row";
import { OtherAccountsSection } from "./other-accounts";
import { RecentTransactionsSection } from "./recent-transactions";
import { RecurringPaymentsSection } from "./recurring-payments";

export function BankSection() {
  const { bankState, bankConnections, refreshBank } = useAppState();
  useBankConnectResult();

  if (bankState === "loading") return <BankSkeleton />;
  if (bankState === "error") return <LoadError title="Couldn't load your banks" onRetry={refreshBank} />;

  return (
    <div className="flex flex-col gap-8 animate-fade-in">
      {bankState === "none" ? (
        <>
          <SettingsSection
            title="Connect a bank"
            description="Pull in your transactions automatically. Recurring payments and spending show up on their own."
          >
            <BankPicker />
          </SettingsSection>
          <OtherAccountsSection />
        </>
      ) : (
        <>
          <SettingsSection title={bankConnections.length === 1 ? "Bank" : "Banks"}>
            {bankConnections.map((conn) => (
              <BankRow key={conn.id} connection={conn} />
            ))}
            <AddAnotherBank />
          </SettingsSection>
          <OtherAccountsSection />
          <IncomeSetup />
          <RecurringPaymentsSection />
          <RecentTransactionsSection />
          <MaintenanceSection />
        </>
      )}
      <p className="px-1 text-caption leading-relaxed text-faint">
        Connected through Enable Banking, a licensed PSD2 provider. Relorum never sees your bank login.
      </p>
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
