"use client";

import { useState } from "react";
import { Pencil, Undo2, X } from "lucide-react";
import { RESUME_ICON } from "@/components/app/item-action-icons";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DateField } from "@/components/app/date-field";
import { EditorActions } from "@/components/app/editor-actions";
import { Field } from "@/components/app/item-form-field";
import { type Ending, type Item, addDays, fromISO, openEnding, shortDate, toISO, withYear } from "@/lib/domain";
import { END_WORDS, endAhead, endedWord, lastPaymentAfter, paymentsBetween, paymentsLeft } from "@/lib/endings";
import type { EndingInput } from "@/lib/items-api";
import { numericInput } from "@/lib/numeric-input";

// Ending an item, any kind, and what it says once it has an end. Relorum
// ends nothing at a provider or a shop: it records what the user did.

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

type BillEnd = "paid-off" | "stopped";

// Always mounted and driven by `open`, so it animates both ways; the form
// re-seeds on every open. With the item's open ending it changes that one;
// without, it sets a new end. suggestedEnd is a date to start from (a
// missed charge's due date).
export function EndDialog({
  open,
  item,
  suggestedEnd,
  onEnd,
  onChange,
  onRemove,
  onClose,
}: {
  open: boolean;
  item: Item;
  suggestedEnd?: string;
  onEnd: (input: EndingInput) => Promise<void>;
  onChange: (input: EndingInput) => Promise<void>;
  onRemove: () => Promise<void>;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        {open && (
          <EndForm
            item={item}
            current={openEnding(item)}
            suggestedEnd={suggestedEnd}
            onSave={openEnding(item) ? onChange : onEnd}
            onRemove={onRemove}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EndForm({
  item,
  current,
  suggestedEnd,
  onSave,
  onRemove,
  onClose,
}: {
  item: Item;
  current: Ending | null;
  suggestedEnd?: string;
  onSave: (input: EndingInput) => Promise<void>;
  onRemove: () => Promise<void>;
  onClose: () => void;
}) {
  const words = END_WORDS[item.type];
  const todayISO = toISO(new Date());
  // A subscription is cancelled, unless it's a fixed term set up front.
  const cancelling = item.type === "subscription" && (current ? current.cancelledOn != null : true);
  const isBill = item.type === "obligation";
  const [billEnd, setBillEnd] = useState<BillEnd>(current && !current.paidOff ? "stopped" : "paid-off");
  // What's been paid for usually runs to the next renewal, and a bill's
  // last payment is at the earliest the next one; anything stopped stops
  // today.
  const defaultEnd = (mode: BillEnd) =>
    (item.type === "subscription" || (isBill && mode === "paid-off")) && item.predictedNext && item.predictedNext > todayISO
      ? item.predictedNext
      : todayISO;
  const [endsOn, setEndsOn] = useState(current?.endsOn ?? suggestedEnd ?? defaultEnd(billEnd));
  const [endTouched, setEndTouched] = useState(false);
  const pickEnd = (iso: string) => {
    setEndTouched(true);
    setEndsOn(iso);
  };
  const pickBillEnd = (mode: BillEnd) => {
    setBillEnd(mode);
    if (!current && !suggestedEnd && !endTouched) setEndsOn(defaultEnd(mode));
  };
  const [cancelledOn, setCancelledOn] = useState(current?.cancelledOn ?? todayISO);
  const [resumesOn, setResumesOn] = useState(current?.resumesOn ?? "");
  const [notes, setNotes] = useState(current?.notes ?? "");
  const [busy, setBusy] = useState(false);

  const paidOff = isBill && billEnd === "paid-off";
  const dateLabel = isBill && !paidOff ? "Last day" : cancelling || isBill ? words.dateLabel : item.type === "subscription" ? "Ends on" : words.dateLabel;
  const valid =
    endsOn !== "" && (!cancelling || (cancelledOn !== "" && cancelledOn <= todayISO)) && (resumesOn === "" || resumesOn > endsOn);

  async function save() {
    setBusy(true);
    const input: EndingInput = {
      endsOn,
      cancelledOn: cancelling ? cancelledOn : undefined,
      resumesOn: resumesOn || undefined,
      paidOff: paidOff || undefined,
      notes: notes.trim() || undefined,
    };
    const saved = await withToast(() => onSave(input), current ? "Saved" : paidOff ? "Last payment set" : words.ended, "Couldn't save it");
    setBusy(false);
    if (saved) onClose();
  }

  async function remove() {
    setBusy(true);
    const removed = await withToast(onRemove, cancelling ? words.resumed : "End removed", "Couldn't remove it");
    setBusy(false);
    if (removed) onClose();
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{words.title(item.name)}</DialogTitle>
        <DialogClose>
          <X className="h-4 w-4" />
        </DialogClose>
      </DialogHeader>
      <DialogBody>
        {isBill && (
          <SegmentedControl
            ariaLabel="How it ends"
            value={billEnd}
            onChange={pickBillEnd}
            options={[
              { value: "paid-off", label: "Paid off" },
              { value: "stopped", label: "Stopped" },
            ]}
          />
        )}
        <p className="text-footnote text-muted-foreground">{explain(item, cancelling, paidOff)}</p>
        {cancelling && (
          <Field label="Cancelled on" htmlFor="end-cancelled-on">
            <DateField id="end-cancelled-on" ariaLabel="Cancelled on" value={cancelledOn} max={todayISO} onChange={setCancelledOn} />
          </Field>
        )}
        <Field label={dateLabel} htmlFor="end-on">
          <DateField id="end-on" ariaLabel={dateLabel} value={endsOn} onChange={pickEnd} yearsAhead={30} />
        </Field>
        {paidOff && item.predictedNext && item.avgIntervalDays > 0 && (
          <PaymentsLeftField next={item.predictedNext} intervalDays={item.avgIntervalDays} endsOn={endsOn} onEndsOn={pickEnd} />
        )}
        {item.type === "subscription" && (
          <Field label="Comes back on" htmlFor="end-resumes">
            <DateField
              id="end-resumes"
              ariaLabel="Comes back on"
              value={resumesOn}
              min={endsOn ? toISO(addDays(fromISO(endsOn), 1)) : undefined}
              placeholder="Not planned"
              clearable
              yearsAhead={2}
              onChange={setResumesOn}
            />
          </Field>
        )}
        <Field label="Note" htmlFor="end-note">
          <Input id="end-note" value={notes} maxLength={500} placeholder="Optional" onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <EditorActions
          saveLabel={current ? "Save" : paidOff ? "Set last payment" : isBill ? "End it" : words.save}
          saveVariant={current || paidOff ? "default" : "warning"}
          cancelLabel="Not now"
          saveDisabled={!valid}
          busy={busy}
          onSave={save}
          onCancel={onClose}
        />
        {current && (
          <Button variant="ghost" size="sm" className="self-start text-muted-foreground" disabled={busy} onClick={remove}>
            <Undo2 />
            {cancelling ? words.resume : "Remove the end"}
          </Button>
        )}
      </DialogBody>
    </>
  );
}

function explain(item: Item, cancelling: boolean, paidOff: boolean): string {
  if (cancelling) return "Relorum stops expecting charges and leaves it out of your monthly total. Its history stays. A date it comes back makes it a pause.";
  if (paidOff) return "Payments are expected up to the last one. After it, it moves to Ended and out of your totals, history kept.";
  if (item.type === "obligation") return "Nothing is expected after its last day, and it leaves your totals. Its history stays.";
  if (item.type === "subscription") return "Renewals are expected until then. After it, it moves to Ended, history kept.";
  if (item.type === "consumable") return "Restocks are expected until then, none after. Its history stays.";
  return "No replacement is expected from then on. Its history stays.";
}

// A loan contract states how many payments are left more often than the
// date of the last one; either sets the other.
function PaymentsLeftField({
  next,
  intervalDays,
  endsOn,
  onEndsOn,
}: {
  next: string;
  intervalDays: number;
  endsOn: string;
  onEndsOn: (iso: string) => void;
}) {
  const [text, setText] = useState("");
  const shown = text || String(paymentsBetween(next, endsOn, intervalDays) ?? "");
  return (
    <Field label="Payments left" htmlFor="end-payments-left">
      <Input
        id="end-payments-left"
        placeholder={`Counting the next, ${shortDate(next)}`}
        value={shown}
        {...numericInput("integer", (v) => {
          setText(v);
          const n = Number.parseInt(v, 10);
          if (n >= 1 && n <= 1200) onEndsOn(toISO(lastPaymentAfter(next, intervalDays, n)));
        })}
      />
    </Field>
  );
}

// What an item with an end says about it, above its numbers: when it ends
// or ended, and the one thing to do about it. Neutral, not red: it's a
// record of what you did.
export function EndBanner({
  item,
  onResume,
  onChange,
  actionClassName,
}: {
  item: Item;
  onResume: () => Promise<unknown>;
  onChange: () => void;
  // Where the narrow layout already has Resume among its round actions.
  actionClassName?: string;
}) {
  const [busy, setBusy] = useState(false);
  const ending = openEnding(item);
  if (!ending) return null;
  const words = END_WORDS[item.type];
  const { title, body } = describe(item, ending);
  const over = item.lifecycle !== "active";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted/60 px-4 py-3 ring-1 ring-foreground/10">
      <div className="flex min-w-0 flex-col">
        <p className="text-callout font-semibold text-foreground">{title}</p>
        <p className="text-footnote text-muted-foreground">
          {body}
          {ending.notes && ` ${ending.notes}`}
        </p>
      </div>
      <div className="flex gap-1.5">
        <Button size="sm" variant="ghost" onClick={onChange}>
          <Pencil />
          Change
        </Button>
        {over && (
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
            <RESUME_ICON />
            {words.resume}
          </Button>
        )}
      </div>
    </div>
  );
}

function describe(item: Item, ending: Ending): { title: string; body: string } {
  const words = END_WORDS[item.type];
  const on = withYear(ending.endsOn);
  if (endAhead(item)) {
    const left = paymentsLeft(item);
    if (ending.paidOff) {
      return {
        title: `Last payment ${on}`,
        body: left == null ? "Then it's paid off." : `${left} ${left === 1 ? "payment" : "payments"} left, then it's paid off.`,
      };
    }
    return { title: `Ends ${on}`, body: "Until then it's expected as usual." };
  }
  switch (item.lifecycle) {
    case "ending":
      return ending.cancelledOn
        ? { title: words.ended, body: `Paid until ${on}. Nothing is expected after that, and it's left out of your totals.` }
        : { title: `Ends ${on}`, body: "Nothing more is due, and it's left out of your totals." };
    case "paused":
      return { title: "Paused", body: `Back ${item.predictedNext ? withYear(item.predictedNext) : ""}. Left out of your totals until then.` };
    default:
      return { title: endedWord(item.type, ending), body: `${ending.paidOff ? "Last payment" : "Ended"} ${on}. Its history stays, out of your totals.` };
  }
}

// Brings an item back. Before its end has passed the end is simply taken
// off; after, it resumes today so the break stays in its history.
export function resumeItem(item: Item, onRemoveEnding: () => Promise<void>, onResume: (on: string) => Promise<void>) {
  const words = END_WORDS[item.type];
  return item.lifecycle === "ending"
    ? withToast(onRemoveEnding, words.resumed, "Couldn't do that")
    : withToast(() => onResume(toISO(new Date())), words.resumed, "Couldn't do that");
}
