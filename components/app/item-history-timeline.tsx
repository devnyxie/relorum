"use client";

import { Button } from "@/components/ui/button";
import { AutosaveText } from "./autosave-field";
import { useSerialSave } from "@/lib/save";
import { useState } from "react";
import { ArrowDown, Ban, Check, Pencil, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import {
  type HistoryEvent,
  type Item,
  EVENT_LABELS,
  TYPE_META,
  formatPrice,
  shortDate,
} from "@/lib/domain";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { useConfirm } from "@/lib/use-confirm";
import { DateField } from "@/components/app/date-field";

// The item's full event history + inline per-event editing and bulk
// delete - only reachable from the item's own full page now, not the mini
// panel, since it's the deepest of the item's views.
export function ItemHistoryTimeline({
  item,
  onEditHistoryEvent,
  onRemoveHistoryEvent,
  onRemoveHistoryEvents,
}: {
  item: Item;
  onEditHistoryEvent: (
    eventId: string,
    input: { occurredAt: string; price?: number; notes?: string },
  ) => Promise<void>;
  onRemoveHistoryEvent: (eventId: string) => void;
  onRemoveHistoryEvents: (eventIds: string[]) => void;
}) {
  const meta = TYPE_META[item.type];
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedEventIds, setSelectedEventIds] = useState<Set<string>>(new Set());
  const { user } = useAuth();
  const currency = item.currency;
  const { confirm, dialog: confirmDialog } = useConfirm();

  const entries = timelineEntries(item);

  function toggleSelectMode() {
    setSelectMode((v) => !v);
    setSelectedEventIds(new Set());
  }

  function toggleEventSelected(id: string) {
    setSelectedEventIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="flex flex-col">
      {confirmDialog}
      <div className="flex items-center justify-between pb-3">
        {item.history.length > 1 ? (
          <span className="flex items-center gap-1 text-caption text-muted-foreground">
            <ArrowDown className="size-3" />
            Newest first
          </span>
        ) : (
          <span />
        )}
        {item.history.length > 1 && (
          <button
            type="button"
            onClick={toggleSelectMode}
            className="text-footnote font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            {selectMode ? "Cancel" : "Select"}
          </button>
        )}
      </div>
      <ul>
        {entries.map((entry, i) => {
          const last = i === entries.length - 1;
          if (entry.kind === "lifecycle") return <LifecycleRow key={entry.key} entry={entry} last={last} />;
          const e = entry.event;
          return (
          <li key={e.id} className="group flex items-start gap-3 py-3.5">
            {editingEventId === e.id ? (
              <HistoryEventEditForm
                event={e}
                currency={currency}
                onDone={() => setEditingEventId(null)}
                onSave={(input) => onEditHistoryEvent(e.id, input)}
              />
            ) : (
              <>
                {/* Marker column self-stretches to the row's full height
                    so the connector line below it reaches the next
                    entry's marker regardless of how tall this row's
                    notes/price content is. */}
                <div className="relative flex w-6 shrink-0 flex-col items-center self-stretch">
                  {selectMode ? (
                    <button
                      type="button"
                      disabled={!e.deletable}
                      onClick={() => toggleEventSelected(e.id)}
                      aria-label={
                        !e.deletable
                          ? "This entry can't be deleted"
                          : selectedEventIds.has(e.id)
                            ? "Deselect entry"
                            : "Select entry"
                      }
                      title={!e.deletable ? "This entry can't be deleted" : undefined}
                      className={cn(
                        "z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors",
                        !e.deletable
                          ? "cursor-not-allowed border-border bg-card text-transparent opacity-40"
                          : selectedEventIds.has(e.id)
                            ? "border-accent bg-accent text-accent-foreground"
                            : "border-border bg-card text-transparent",
                      )}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <span
                      className="z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                      style={{ backgroundColor: `color-mix(in oklab, ${meta.colorVar} 16%, var(--card))` }}
                    >
                      <RefreshCw className="h-3 w-3" style={{ color: meta.colorVar }} />
                    </span>
                  )}
                  {!last && (
                    <span aria-hidden className="mt-1 w-px flex-1 bg-border" />
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-footnote text-foreground">{EVENT_LABELS[e.kind]}</span>
                  <span className="text-caption text-faint">
                    {shortDate(e.date)}
                    {e.fromBank && " · from your bank"}
                  </span>
                  {e.notes && (
                    <span className="truncate text-caption text-muted-foreground">{e.notes}</span>
                  )}
                </div>
                {e.price != null && (
                  <span className="shrink-0 text-footnote tabular-nums text-muted-foreground">
                    {formatPrice(e.price, e.currency)}
                  </span>
                )}
                {!selectMode && (
                  // Hidden-until-hover only above md (desktop) - a touch
                  // user has no pointer to hover with.
                  <div className="flex shrink-0 items-center transition-opacity md:opacity-0 md:group-hover:opacity-100">
                    {/* A bank charge's date and amount are the bank's. */}
                    {!e.fromBank && (
                      <button
                        type="button"
                        aria-label="Edit history entry"
                        onClick={() => setEditingEventId(e.id)}
                        className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    )}
                    {e.deletable && (
                      <button
                        type="button"
                        aria-label={e.fromBank ? "Take charge off item" : "Delete history entry"}
                        onClick={async () => {
                          const confirmed = await confirm(
                            e.fromBank
                              ? {
                                  title: "Take this charge off the item?",
                                  description: "It stays in your bank history and won't come back here on its own.",
                                  confirmLabel: "Take off",
                                  destructive: true,
                                }
                              : {
                                  title: "Delete this history entry?",
                                  description: "This can't be undone.",
                                  confirmLabel: "Delete",
                                  destructive: true,
                                },
                          );
                          if (confirmed) onRemoveHistoryEvent(e.id);
                        }}
                        className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-destructive"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </li>
          );
        })}
      </ul>

      {selectMode && selectedEventIds.size > 0 && (
        <div className="border-t border-border pt-3">
          <button
            type="button"
            disabled={selectedEventIds.size >= item.history.length}
            onClick={async () => {
              const confirmed = await confirm({
                title: `Delete ${selectedEventIds.size} history ${selectedEventIds.size === 1 ? "entry" : "entries"}?`,
                description: "This can't be undone.",
                confirmLabel: "Delete",
                destructive: true,
              });
              if (confirmed) {
                onRemoveHistoryEvents(Array.from(selectedEventIds));
                setSelectMode(false);
                setSelectedEventIds(new Set());
              }
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-destructive/40 py-2 text-caption font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {selectedEventIds.size >= item.history.length
              ? "Can't delete every entry"
              : `Delete ${selectedEventIds.size} selected`}
          </button>
        </div>
      )}
    </div>
  );
}

type LifecycleEntry = { kind: "lifecycle"; key: string; date: string; label: string; note?: string; Icon: typeof Ban };
type TimelineEntry = { kind: "event"; date: string; event: HistoryEvent } | LifecycleEntry;

// History plus a subscription's breaks, newest first. On a shared date the
// lifecycle change reads as the later thing.
function timelineEntries(item: Item): TimelineEntry[] {
  const lifecycle: LifecycleEntry[] = item.cancellations.flatMap((c) => {
    const cancelled: LifecycleEntry = {
      kind: "lifecycle",
      key: `${c.id}-cancelled`,
      date: c.cancelledOn,
      label: "Marked as cancelled",
      note: [`Paid until ${shortDate(c.paidUntil)}`, c.notes].filter(Boolean).join(" · "),
      Icon: Ban,
    };
    return c.resubscribedOn
      ? [{ kind: "lifecycle", key: `${c.id}-resubscribed`, date: c.resubscribedOn, label: "Resubscribed", Icon: RotateCcw }, cancelled]
      : [cancelled];
  });
  const events: TimelineEntry[] = item.history.map((event) => ({ kind: "event", date: event.date, event }));
  return [...lifecycle, ...events].sort((a, b) => b.date.localeCompare(a.date));
}

// Read-only: a cancellation is undone from the item itself.
function LifecycleRow({ entry, last }: { entry: LifecycleEntry; last: boolean }) {
  return (
    <li className="flex items-start gap-3 py-3.5">
      <div className="relative flex w-6 shrink-0 flex-col items-center self-stretch">
        <span className="z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15">
          <entry.Icon className="h-3 w-3 text-accent" />
        </span>
        {!last && <span aria-hidden className="mt-1 w-px flex-1 bg-border" />}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-footnote text-foreground">{entry.label}</span>
        <span className="text-caption text-faint">{shortDate(entry.date)}</span>
        {entry.note && <span className="truncate text-caption text-muted-foreground">{entry.note}</span>}
      </div>
    </li>
  );
}

// Each field of the entry saves on its own; Done just closes the editor.
function HistoryEventEditForm({
  event,
  currency,
  onSave,
  onDone,
}: {
  event: HistoryEvent;
  currency: string;
  onSave: (input: { occurredAt: string; price?: number; notes?: string }) => Promise<void>;
  onDone: () => void;
}) {
  const { queue } = useSerialSave(onSave);
  const save = (override: Partial<{ occurredAt: string; price: number | undefined; notes: string | undefined }>) =>
    queue({ occurredAt: event.date, price: event.price ?? undefined, notes: event.notes || undefined, ...override });

  return (
    <div className="flex flex-1 flex-col gap-2 py-1">
      <div className="flex flex-wrap items-center gap-2">
        <DateField
          ariaLabel="Date"
          value={event.date}
          onChange={(occurredAt) => {
            if (occurredAt && occurredAt !== event.date) save({ occurredAt });
          }}
          className="min-w-0"
        />
        <AutosaveText
          value={event.price != null ? String(event.price) : ""}
          format={(price) => formatPrice(Number(price), currency)}
          emptyLabel="Add a price"
          numeric="decimal"
          parse={(raw) => {
            const trimmed = raw.trim();
            if (trimmed === "") return "";
            const parsed = Number(trimmed);
            return Number.isNaN(parsed) || parsed < 0 ? null : trimmed;
          }}
          onSave={(price) => save({ price: price === "" ? undefined : Number(price) })}
          ariaLabel="Price"
        />
      </div>
      <AutosaveText
        value={event.notes ?? ""}
        emptyLabel="Add a note"
        parse={(raw) => raw.trim()}
        onSave={(notes) => save({ notes: notes || undefined })}
        ariaLabel="Notes"
        multiline
      />
      <Button variant="outline" size="field" className="self-end pointer-coarse:self-stretch" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}
