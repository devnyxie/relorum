"use client";

import { Loader2 } from "lucide-react";
import { RecurringPaymentsSection } from "@/components/app/settings/bank/recurring-payments";
import { useAppState } from "@/lib/app-state";
import { StepCard, StepHeader, StepNote } from "./step-parts";

export function RecurringStep() {
  const { bankSyncing } = useAppState();

  return (
    <>
      <StepHeader
        title="Payments that repeat"
        description="We looked for rent, subscriptions and bills in your transactions. Track the ones that matter and we'll match their charges from now on."
      />
      <RecurringPaymentsSection
        untitled
        empty={
          <StepCard>
            {bankSyncing ? (
              <p className="flex items-center gap-2 text-footnote text-muted-foreground" role="status">
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                Still pulling in your transactions. Suggestions show up here as soon as it&apos;s done.
              </p>
            ) : (
              <p className="text-footnote text-muted-foreground">
                Nothing repeats often enough yet. As more transactions come in, suggestions appear in Settings → Banks & accounts.
              </p>
            )}
          </StepCard>
        }
      />
      <StepNote>Dismissed something by mistake? It stays under Dismissed, ready to restore.</StepNote>
    </>
  );
}
