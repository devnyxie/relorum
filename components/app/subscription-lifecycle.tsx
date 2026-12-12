"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/app/date-field";
import { EditorActions } from "@/components/app/editor-actions";
import { Field } from "@/components/app/item-form-field";
import { type Item, toISO } from "@/lib/domain";

// Recording a subscription's cancellation. Relorum can't cancel anything at
// the provider, so every word here is about what the user did.

export type CancelInput = { cancelledOn: string; paidUntil: string; notes?: string };

export async function withToast(work: () => Promise<void>, success: string, failure: string): Promise<boolean> {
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
      "Cancelled",
      "Couldn't cancel it",
    );
    setBusy(false);
    if (saved) onClose();
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Cancel {item.name}?</DialogTitle>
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
          saveLabel="Cancel subscription"
          saveVariant="warning"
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
