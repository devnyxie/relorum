"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { LOG_ACTION_LABELS, toISO, type Item } from "@/lib/domain";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/app/item-form-field";

// Shared "Log {noun}" date picker for every item type's log action
// (subscription "Log renewal", consumable "Used", durable "Replaced",
// obligation "Log payment") - replaces the old instant-fire-on-click
// behavior so a log can be backdated. Bounded to [item.lastLogged, today]
// to keep event order sane and disallow future-dated logs.
//
// Always mounted and driven by `open` so the dialog animates both ways; the
// form only exists while the popup does, so the date re-seeds on every open.
export function LogEventModal({
  open,
  item,
  onSave,
  onClose,
}: {
  open: boolean;
  item: Item | null;
  onSave: (occurredAt: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">{item && <LogEventForm item={item} onSave={onSave} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function LogEventForm({
  item,
  onSave,
  onClose,
}: {
  item: Item;
  onSave: (occurredAt: string) => void;
  onClose: () => void;
}) {
  const todayISO = toISO(new Date());
  const [date, setDate] = useState(todayISO);
  const action = LOG_ACTION_LABELS[item.type];
  const dateValid = date.length > 0 && date <= todayISO && date >= item.lastLogged;

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {action} — {item.name}
        </DialogTitle>
        <DialogClose>
          <X className="h-4 w-4" />
        </DialogClose>
      </DialogHeader>

      <DialogBody>
        <Field label="Date">
          <input
            type="date"
            value={date}
            min={item.lastLogged}
            max={todayISO}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-md border border-border bg-card px-3 py-2 text-footnote text-foreground focus:border-accent focus:outline-none"
          />
        </Field>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={!dateValid}
            onClick={() => onSave(date)}
            className="flex-1 rounded-md bg-accent py-2 text-footnote font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {action}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-md border border-border py-2 text-footnote text-muted-foreground transition-colors hover:bg-raised"
          >
            Cancel
          </button>
        </div>
      </DialogBody>
    </>
  );
}
