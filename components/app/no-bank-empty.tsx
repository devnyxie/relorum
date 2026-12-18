"use client";

import Link from "next/link";
import { Landmark, Loader2, RefreshCw, Wallet } from "lucide-react";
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
import { useInstanceStatus } from "@/lib/instance-api";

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
  const instance = useInstanceStatus();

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
            <Button size="lg" variant="outline" onClick={syncBank}>
              <RefreshCw />
              Sync now
            </Button>
          </EmptyContent>
        )}
      </Empty>
    );
  }

  // Without bank sync on this instance, accounts kept by hand are the way in.
  const canConnect = instance?.features.bank ?? true;
  return (
    <Empty className={className}>
      <EmptyHeader>
        <EmptyMedia variant="icon">{canConnect ? <Landmark /> : <Wallet />}</EmptyMedia>
        <EmptyTitle>{canConnect ? title : "No accounts yet"}</EmptyTitle>
        <EmptyDescription>
          {canConnect ? description : "Add cash or any account by hand, and update its balance now and then."}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex-row flex-wrap justify-center">
        <Button size="lg" nativeButton={false} render={<Link href={canConnect ? "/settings/bank" : "/settings/bank#other-accounts"} />}>
          {canConnect ? "Connect a bank" : "Add an account"}
        </Button>
        {canConnect && (
          <Button size="lg" variant="outline" nativeButton={false} render={<Link href="/settings/bank#other-accounts" />}>
            Add one by hand
          </Button>
        )}
      </EmptyContent>
    </Empty>
  );
}
