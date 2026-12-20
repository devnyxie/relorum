"use client";

import { useState } from "react";
import { AlertTriangle, CircleSlash, Unlink2 } from "lucide-react";
import { EndIcon, RESUME_ICON } from "@/components/app/item-action-icons";
import { Button } from "@/components/ui/button";
import {
  type Item,
  formatPrice,
  hasStockRange,
  isBankFed,
  missedCharge,
  openEnding,
  shortDate,
  stockPhase,
} from "@/lib/domain";
import { cn } from "@/lib/utils";
import { END_WORDS } from "@/lib/endings";
import { withToast } from "./item-ending";

// Things that need you: the bank disagreeing with what's recorded, or a
// durable outliving its usual life.
export function ItemNotices({
  item,
  onEnd,
  onResume,
  onRemoveCharge,
  onExtend,
  onLog,
}: {
  item: Item;
  onEnd: (suggestedEnd?: string) => void;
  onResume: (on: string) => Promise<void>;
  onRemoveCharge: (eventId: string) => void;
  onExtend: () => void;
  onLog: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const ending = openEnding(item);
  const lateCharge = ending && item.chargeAfterEndId ? item.history.find((e) => e.id === item.chargeAfterEndId) : undefined;
  const words = END_WORDS[item.type];

  if (missedCharge(item) && item.predictedNext) {
    return (
      <Notice
        icon={CircleSlash}
        tone="accent"
        title={item.lastLogged ? `No charge since ${shortDate(item.lastLogged)}` : "No charge yet"}
        body={`It was due ${shortDate(item.predictedNext)}. If you cancelled it, cancel it here too so Relorum stops expecting it.`}
      >
        <Button size="sm" variant="warning" onClick={() => onEnd(item.predictedNext ?? undefined)}>
          <EndIcon type={item.type} />
          Cancel
        </Button>
      </Notice>
    );
  }

  if (ending && lateCharge) {
    return (
      <Notice
        icon={AlertTriangle}
        tone="destructive"
        title={`Charged ${formatPrice(lateCharge.price, lateCharge.currency)} after it ended`}
        body={`It ended ${shortDate(ending.endsOn)}, and a charge came in on ${shortDate(lateCharge.date)}.`}
      >
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await withToast(() => onResume(lateCharge.date), words.resumed, "Couldn't do that");
            setBusy(false);
          }}
        >
          <RESUME_ICON />
          {item.type === "subscription" ? "I resubscribed" : "It's back"}
        </Button>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => onRemoveCharge(lateCharge.id)}>
          <Unlink2 />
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

export function Notice({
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
