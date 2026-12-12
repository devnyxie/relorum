"use client";

import { useState } from "react";
import { AlertTriangle, CircleSlash } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  type Item,
  formatPrice,
  hasStockRange,
  isBankFed,
  missedCharge,
  openCancellation,
  shortDate,
  stockPhase,
  toISO,
} from "@/lib/domain";
import { cn } from "@/lib/utils";
import { withToast } from "./subscription-lifecycle";

// Brings a cancelled subscription back. Still inside its paid period, the
// cancellation is simply undone; after it, it resubscribes from today so the
// break stays in its history.
export function resumeSubscription(item: Item, onUndoCancel: () => Promise<void>, onResubscribe: (on: string) => Promise<void>) {
  return item.lifecycle === "ending"
    ? withToast(onUndoCancel, "Resubscribed", "Couldn't resubscribe")
    : withToast(() => onResubscribe(toISO(new Date())), "Resubscribed", "Couldn't resubscribe");
}

// The one place a cancelled subscription says so. Neutral, not red: it's a
// record of what you did, not a problem. The rest of the page goes quiet.
export function CancelledBanner({
  item,
  onResume,
  actionClassName,
}: {
  item: Item;
  onResume: () => Promise<unknown>;
  // Where the narrow layout already has Resume among its round actions.
  actionClassName?: string;
}) {
  const [busy, setBusy] = useState(false);
  const cancellation = openCancellation(item);
  if (!cancellation) return null;
  const ending = item.lifecycle === "ending";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted/60 px-4 py-3 ring-1 ring-foreground/10">
      <div className="flex min-w-0 flex-col">
        <p className="text-callout font-semibold text-foreground">Cancelled</p>
        <p className="text-footnote text-muted-foreground">
          {ending
            ? `Paid until ${shortDate(cancellation.paidUntil)}. Nothing is expected after that, and it's left out of your totals.`
            : `Ended ${shortDate(cancellation.paidUntil)}. It's left out of your totals.`}
          {cancellation.notes && ` ${cancellation.notes}`}
        </p>
      </div>
      <Button
          size="sm"
          variant="outline"
          className={actionClassName}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onResume();
            setBusy(false);
          }}
        >
          Resubscribe
        </Button>
    </div>
  );
}

// Things that need you: the bank disagreeing with what's recorded, or a
// durable outliving its usual life.
export function ItemNotices({
  item,
  onMarkCancelled,
  onResubscribe,
  onRemoveCharge,
  onExtend,
  onLog,
}: {
  item: Item;
  onMarkCancelled: (paidUntil?: string) => void;
  onResubscribe: (on: string) => Promise<void>;
  onRemoveCharge: (eventId: string) => void;
  onExtend: () => void;
  onLog: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const cancellation = openCancellation(item);
  const lateCharge = cancellation && item.chargeAfterEndId ? item.history.find((e) => e.id === item.chargeAfterEndId) : undefined;

  if (missedCharge(item) && item.predictedNext) {
    return (
      <Notice
        icon={CircleSlash}
        tone="accent"
        title={item.lastLogged ? `No charge since ${shortDate(item.lastLogged)}` : "No charge yet"}
        body={`It was due ${shortDate(item.predictedNext)}. If you cancelled it, cancel it here too so Relorum stops expecting it.`}
      >
        <Button size="sm" variant="warning" onClick={() => onMarkCancelled(item.predictedNext ?? undefined)}>
          Cancel
        </Button>
      </Notice>
    );
  }

  if (cancellation && lateCharge) {
    return (
      <Notice
        icon={AlertTriangle}
        tone="destructive"
        title={`Charged ${formatPrice(lateCharge.price, lateCharge.currency)} after your paid period`}
        body={`You had paid until ${shortDate(cancellation.paidUntil)}, and a charge came in on ${shortDate(lateCharge.date)}.`}
      >
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await withToast(() => onResubscribe(lateCharge.date), "Resubscribed", "Couldn't resubscribe");
            setBusy(false);
          }}
        >
          I resubscribed
        </Button>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => onRemoveCharge(lateCharge.id)}>
          Take it off this item
        </Button>
      </Notice>
    );
  }

  // Only a durable's gauge is still a day-based guess worth confirming.
  const overrun =
    item.type === "durable" && hasStockRange(item) && stockPhase(item) === "overrun" && !isBankFed(item) && item.stockCount === 0;
  if (overrun) {
    return (
      <Notice icon={CircleSlash} tone="accent" title="Still have some left?" body="It's past how long one usually lasts.">
        <Button variant="outline" size="sm" onClick={onExtend}>
          Not yet
        </Button>
        <Button size="sm" onClick={onLog}>
          I&apos;m out
        </Button>
      </Notice>
    );
  }

  return null;
}

function Notice({
  icon: Icon,
  tone,
  title,
  body,
  children,
}: {
  icon: typeof AlertTriangle;
  tone: "accent" | "destructive";
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-full",
          tone === "accent" ? "bg-accent/12 text-accent" : "bg-destructive/12 text-destructive",
        )}
      >
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-callout font-medium text-foreground">{title}</span>
          <span className="text-footnote text-muted-foreground">{body}</span>
        </div>
        <div className="flex flex-wrap gap-2">{children}</div>
      </div>
    </div>
  );
}
