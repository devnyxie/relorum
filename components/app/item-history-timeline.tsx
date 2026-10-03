"use client";

import { useState } from "react";
import { ArrowDown, Check, Pencil, RefreshCw, Trash2 } from "lucide-react";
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
  ) => void;
  onRemoveHistoryEvent: (eventId: string) => void;
  onRemoveHistoryEvents: (eventIds: string[]) => void;
}) {
  const meta = TYPE_META[item.type];
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedEventIds, setSelectedEventIds] = useState<Set<string>>(new Set());
  const { user } = useAuth();
  const currency = user?.currency || "USD";
  const { confirm, dialog: confirmDialog } = useConfirm();
  // A bank-linked item's history is matched live from real transactions,
  // not backed by an item_events row at all - nothing there to edit/delete.
  const historyEditable = !(item.bankLinked || !!item.binding);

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
        <div className="flex items-center gap-2">
          <h2 className="px-1 text-caption font-medium uppercase tracking-wide text-faint">History</h2>
          {item.history.length > 1 && (
            <span className="flex items-center gap-0.5 text-caption2 text-faint">
              <ArrowDown className="h-2.5 w-2.5" />
              Newest first
            </span>
          )}
        </div>
        {historyEditable && item.history.length > 1 && (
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
        {item.history.map((e, i) => (
          <li key={e.id} className="group flex items-start gap-3 py-3.5">
            {editingEventId === e.id ? (
              <HistoryEventEditForm
                event={e}
                currency={currency}
                onCancel={() => setEditingEventId(null)}
                onSave={(input) => {
                  onEditHistoryEvent(e.id, input);
                  setEditingEventId(null);
                }}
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
                  {i !== item.history.length - 1 && (
                    <span aria-hidden className="mt-1 w-px flex-1 bg-border" />
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-footnote text-foreground">{EVENT_LABELS[e.kind]}</span>
                  <span className="text-caption text-faint">{shortDate(e.date)}</span>
                  {e.notes && (
                    <span className="truncate text-caption text-muted-foreground">{e.notes}</span>
                  )}
                </div>
                {e.price != null && (
                  <span className="shrink-0 text-footnote tabular-nums text-muted-foreground">
                    {formatPrice(e.price, currency)}
                  </span>
                )}
                {historyEditable && !selectMode && (
                  // Hidden-until-hover only above md (desktop) - see
                  // item-detail-shared.tsx's RowEditButton for the same
                  // reasoning, a touch user has no pointer to hover with.
                  <div className="flex shrink-0 items-center transition-opacity md:opacity-0 md:group-hover:opacity-100">
                    <button
                      type="button"
                      aria-label="Edit history entry"
                      onClick={() => setEditingEventId(e.id)}
                      className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    {e.deletable && (
                      <button
                        type="button"
                        aria-label="Delete history entry"
                        onClick={async () => {
                          const confirmed = await confirm({
                            title: "Delete this history entry?",
                            description: "This can't be undone.",
                            confirmLabel: "Delete",
                            destructive: true,
                          });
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
        ))}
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

function HistoryEventEditForm({
  event,
  currency,
  onSave,
  onCancel,
}: {
  event: HistoryEvent;
  currency: string;
  onSave: (input: { occurredAt: string; price?: number; notes?: string }) => void;
  onCancel: () => void;
}) {
  const [date, setDate] = useState(event.date);
  const [price, setPrice] = useState(event.price != null ? String(event.price) : "");
  const [notes, setNotes] = useState(event.notes ?? "");

  const parsedPrice = price.trim() === "" ? null : Number(price);
  const priceValid =
    price.trim() === "" || (parsedPrice !== null && !Number.isNaN(parsedPrice) && parsedPrice >= 0);

  return (
    <div className="flex flex-1 flex-col gap-1.5 py-1">
      <div className="flex gap-1.5">
        <input
          autoFocus
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="w-full min-w-0 rounded-md border border-border bg-card px-2 py-1 text-caption text-foreground focus:border-accent focus:outline-none"
        />
        <div className="flex shrink-0 items-center gap-1 rounded-md border border-border bg-card pl-2">
          <span className="shrink-0 text-caption2 text-faint">{currency}</span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="0.00"
            className="w-16 bg-transparent py-1 pr-2 text-caption text-foreground placeholder:text-faint focus:outline-none"
          />
        </div>
      </div>
      <input
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Notes (optional)"
        className="w-full rounded-md border border-border bg-card px-2 py-1 text-caption text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
      />
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={date.length === 0 || !priceValid}
          onClick={() =>
            onSave({
              occurredAt: date,
              price: parsedPrice ?? undefined,
              notes: notes.trim() || undefined,
            })
          }
          className="flex-1 rounded-md bg-accent py-1 text-caption2 font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-md border border-border py-1 text-caption2 text-muted-foreground hover:bg-card"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
