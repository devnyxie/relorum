"use client";

import Link from "next/link";
import { Landmark, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { useAppState } from "@/lib/app-state";

// The empty state of anything that only fills in from a bank: asks for a
// connection when there is none, and says a sync is on its way when there is.
export function NoBankEmpty({
  title = "No bank connected",
  description,
  className,
}: {
  title?: string;
  /** Why connecting helps on this page. */
  description: string;
  className?: string;
}) {
  const { bankState, bankSyncing, bankSync, syncBank } = useAppState();

  if (bankState === "connected") {
    const canSync = !bankSyncing && !bankSync?.next_sync_at;
    return (
      <Empty className={className}>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            {bankSyncing ? <Loader2 className="animate-spin" /> : <Landmark />}
          </EmptyMedia>
          <EmptyTitle>{bankSyncing ? "Pulling in your transactions" : "No transactions yet"}</EmptyTitle>
          <EmptyDescription>
            {bankSyncing
              ? "Your bank is connected. This fills in as soon as the sync finishes."
              : "Your bank is connected, but nothing has come in yet."}
          </EmptyDescription>
        </EmptyHeader>
        {canSync && (
          <EmptyContent>
            <Button className="h-11" variant="outline" onClick={syncBank}>
              <RefreshCw />
              Sync now
            </Button>
          </EmptyContent>
        )}
      </Empty>
    );
  }

  return (
    <Empty className={className}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Landmark />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button className="h-11" nativeButton={false} render={<Link href="/settings/bank" />}>
          Connect a bank
        </Button>
      </EmptyContent>
    </Empty>
  );
}
