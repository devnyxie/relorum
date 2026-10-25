"use client";

import { useState } from "react";
import { AlertTriangle, CircleSlash, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/app/date-field";
import { EditorActions } from "@/components/app/editor-actions";
import { Field } from "@/components/app/item-form-field";
import {
  type Item,
  formatPrice,
  missedCharge,
  openCancellation,
  shortDate,
  toISO,
} from "@/lib/domain";
import { cn } from "@/lib/utils";

// A subscription's cancel/resubscribe flow. Relorum can't cancel anything at
// the provider, so every word here is about recording what the user did.

export type CancelInput = { cancelledOn: string; paidUntil: string; notes?: string };

async function withToast(work: () => Promise<void>, success: string, failure: string): Promise<boolean> {
  try {
    await work();
    toast.success(success);
    return true;
  } catch (err) {
    toast.error(err instanceof Error ? err.message : failure);
    return false;
  }
}

// Always mounted and driven by `open`, so it animates both ways; the form
// re-seeds on every open. A centred card with a mouse, a bottom sheet on a
// phone (see components/ui/dialog.tsx).
export function CancelSubscriptionDialog({
  open,
  item,
  paidUntil,
  onSave,
  onClose,
}: {
  open: boolean;
  item: Item;
  paidUntil?: string;
  onSave: (input: CancelInput) => Promise<void>;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        {open && <CancelForm item={item} paidUntil={paidUntil} onSave={onSave} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function CancelForm({
  item,
  paidUntil: initialPaidUntil,
  onSave,
  onClose,
}: {
  item: Item;
  paidUntil?: string;
  onSave: (input: CancelInput) => Promise<void>;
  onClose: () => void;
}) {
  const todayISO = toISO(new Date());
  const [cancelledOn, setCancelledOn] = useState(todayISO);
  // What's been paid for usually runs to the next renewal.
  const [paidUntil, setPaidUntil] = useState(initialPaidUntil ?? item.predictedNext ?? todayISO);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = cancelledOn !== "" && cancelledOn <= todayISO && paidUntil !== "";

  async function save() {
    setBusy(true);
    const saved = await withToast(
      () => onSave({ cancelledOn, paidUntil, notes: notes.trim() || undefined }),
      "Marked as cancelled",
      "Couldn't mark it as cancelled",
    );
    setBusy(false);
    if (saved) onClose();
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Mark {item.name} as cancelled?</DialogTitle>
        <DialogClose>
          <X className="h-4 w-4" />
        </DialogClose>
      </DialogHeader>
      <DialogBody>
        <p className="text-footnote text-muted-foreground">
          Relorum stops expecting charges after the date you&apos;ve paid until and leaves it out of your monthly
          total. Its history stays.
        </p>
        <Field label="Cancelled on" htmlFor="cancel-on">
          <DateField id="cancel-on" ariaLabel="Cancelled on" value={cancelledOn} max={todayISO} onChange={setCancelledOn} />
        </Field>
        <Field label="Paid until" htmlFor="cancel-paid-until">
          <DateField id="cancel-paid-until" ariaLabel="Paid until" value={paidUntil} onChange={setPaidUntil} yearsAhead={2} />
        </Field>
        <Field label="Note" htmlFor="cancel-note">
          <Input
            id="cancel-note"
            value={notes}
            maxLength={500}
            placeholder="Optional"
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
        <EditorActions
          saveLabel="Mark as cancelled"
          cancelLabel="Not now"
          saveDisabled={!valid}
          busy={busy}
          onSave={save}
          onCancel={onClose}
        />
      </DialogBody>
    </>
  );
}

// The hero's caption once a subscription is cancelled.
export function CancelledStatusLine({ item }: { item: Item }) {
  const cancellation = openCancellation(item);
  if (!cancellation) return null;
  return (
    <span>
      {item.lifecycle === "ending" ? (
        <>
          Ends <span className="font-medium text-accent">{shortDate(cancellation.paidUntil)}</span>. You marked it
          cancelled on {shortDate(cancellation.cancelledOn)}.
        </>
      ) : (
        <>
          <span className="font-medium text-foreground">Inactive since {shortDate(cancellation.paidUntil)}.</span> No more
          charges expected.
        </>
      )}
    </span>
  );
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
        <div className="flex gap-2 pointer-coarse:flex-col">{children}</div>
      </div>
    </div>
  );
}

// What the drawer shows about a subscription's lifecycle, under its status
// line: a way back once it's cancelled, and the bank's word when it
// disagrees with what's recorded.
export function SubscriptionLifecycleNotices({
  item,
  onMarkCancelled,
  onUndoCancel,
  onResubscribe,
  onRemoveCharge,
}: {
  item: Item;
  onMarkCancelled: (paidUntil?: string) => void;
  onUndoCancel: () => Promise<void>;
  onResubscribe: (on: string) => Promise<void>;
  onRemoveCharge: (eventId: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const cancellation = openCancellation(item);

  async function run(work: () => Promise<void>, success: string, failure: string) {
    setBusy(true);
    await withToast(work, success, failure);
    setBusy(false);
  }

  if (missedCharge(item) && item.predictedNext) {
    return (
      <Notice
        icon={CircleSlash}
        tone="accent"
        title={`No charge since ${shortDate(item.lastLogged)}`}
        body={`It was due ${shortDate(item.predictedNext)}. If you cancelled it, mark it here so Relorum stops expecting it.`}
      >
        <Button size="field" onClick={() => onMarkCancelled(item.predictedNext ?? undefined)}>
          Mark as cancelled…
        </Button>
      </Notice>
    );
  }

  if (!cancellation) return null;

  const charge = item.chargeAfterEndId ? item.history.find((e) => e.id === item.chargeAfterEndId) : undefined;
  if (charge) {
    return (
      <Notice
        icon={AlertTriangle}
        tone="destructive"
        title={`Charged ${formatPrice(charge.price, charge.currency)} after your paid period`}
        body={`You had paid until ${shortDate(cancellation.paidUntil)}, and a charge came in on ${shortDate(charge.date)}.`}
      >
        <Button
          size="field"
          disabled={busy}
          onClick={() => run(() => onResubscribe(charge.date), "Resubscribed", "Couldn't resubscribe")}
        >
          I resubscribed
        </Button>
        <Button variant="outline" size="field" disabled={busy} onClick={() => onRemoveCharge(charge.id)}>
          Take it off this item
        </Button>
      </Notice>
    );
  }

  const ending = item.lifecycle === "ending";
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-card pl-4 pr-1.5 ring-1 ring-foreground/10">
      <span className="text-footnote text-muted-foreground">{ending ? "Marked by mistake?" : `Back on ${item.name}?`}</span>
      <Button
        variant="ghost"
        size="sm"
        disabled={busy}
        onClick={() =>
          ending
            ? run(onUndoCancel, "Cancellation undone", "Couldn't undo")
            : run(() => onResubscribe(toISO(new Date())), "Resubscribed", "Couldn't resubscribe")
        }
      >
        <RotateCcw />
        {ending ? "Undo" : "Resubscribe"}
      </Button>
    </div>
  );
}
