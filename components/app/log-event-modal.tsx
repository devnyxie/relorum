"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { LOG_ACTION_LABELS, toISO, type Item } from "@/lib/domain";

// Shared "Log {noun}" date picker for every item type's log action
// (subscription "Log renewal", consumable "Used", durable "Replaced",
// obligation "Log payment") - replaces the old instant-fire-on-click
// behavior so a log can be backdated. Bounded to [item.lastLogged, today]
// to keep event order sane and disallow future-dated logs - chrome/date
// pattern mirrors AddItemModal/HistoryEventEditForm in detail-panel.tsx.
export function LogEventModal({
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

  const dateValid = date.length > 0 && date <= todayISO && date >= item.lastLogged;

  return (
    // pointer-events-auto: overrides the "none" Vaul's drawer sets on
    // body while open (see dialog.tsx's identical comment) - this modal
    // predates that shared component and isn't portaled through it.
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-background/70 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={LOG_ACTION_LABELS[item.type]}
        className="relative w-full max-w-sm rounded-xl border border-border bg-popover p-5 duration-150 animate-in fade-in zoom-in-95"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[15px] font-medium text-foreground">
            {LOG_ACTION_LABELS[item.type]} — {item.name}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-medium uppercase tracking-widest text-faint">Date</label>
          <input
            autoFocus
            type="date"
            value={date}
            min={item.lastLogged}
            max={todayISO}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-md border border-border bg-card px-3 py-2 text-[13px] text-foreground focus:border-accent focus:outline-none"
          />
        </div>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            disabled={!dateValid}
            onClick={() => onSave(date)}
            className="flex-1 rounded-md bg-accent py-2 text-[13px] font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {LOG_ACTION_LABELS[item.type]}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-md border border-border py-2 text-[13px] text-muted-foreground transition-colors hover:bg-card"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
