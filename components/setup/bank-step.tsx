"use client";

import { Loader2 } from "lucide-react";
import { AddAnotherBank, BankPicker } from "@/components/app/bank-picker";
import { LoadError } from "@/components/app/load-error";
import { SettingsSection } from "@/components/app/settings/settings-list";
import { BankRow } from "@/components/app/settings/bank/bank-row";
import { Skeleton } from "@/components/ui/skeleton";
import { useAppState } from "@/lib/app-state";
import { useBankConnectResult } from "@/lib/use-bank-connect-result";
import { StepCard, StepHeader, StepNote } from "./step-parts";

const RETURN_TO = "/setup/bank";

export function BankStep() {
  const { bankState, bankConnections, bankSyncing, refreshBank } = useAppState();
  useBankConnectResult();

  return (
    <>
      <StepHeader
        title="Connect your bank"
        description="Your transactions come in on their own, and we spot the payments that repeat. Access is read-only."
      />
      {bankState === "loading" ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : bankState === "error" ? (
        <LoadError title="Couldn't load your banks" onRetry={refreshBank} />
      ) : bankState === "none" ? (
        <StepCard>
          <BankPicker returnTo={RETURN_TO} />
        </StepCard>
      ) : (
        <>
          <SettingsSection>
            {bankConnections.map((conn) => (
              <BankRow key={conn.id} connection={conn} />
            ))}
            <AddAnotherBank returnTo={RETURN_TO} />
          </SettingsSection>
          {bankSyncing && (
            <p className="flex items-center gap-2 px-1 text-footnote text-muted-foreground" role="status">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              Pulling in your transactions. You can carry on meanwhile.
            </p>
          )}
        </>
      )}
      <StepNote>
        Connected through Enable Banking, a licensed PSD2 provider. Relorum never sees your bank login.
      </StepNote>
    </>
  );
}
