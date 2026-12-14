"use client";

import { useState } from "react";
import { Check, Landmark, Pencil, Trash2 } from "lucide-react";
import {
  type EventKind,
  type HistoryEvent,
  type Item,
  type ItemType,
  EVENT_LABELS,
  dueStatus,
  formatPrice,
  fromISO,
  hasStockRange,
  isBankFed,
  isSpendEvent,
  openEnding,
  shortDate,
  withYear,
  TODAY,
  toISO,
} from "@/lib/domain";
import { END_WORDS, endedWord } from "@/lib/endings";
import { useSerialSave } from "@/lib/save";
import { useConfirm } from "@/lib/use-confirm";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { AutosaveText } from "./autosave-field";
import { DateField } from "./date-field";
import { DetailSection } from "./detail-layout";

type EditInput = { occurredAt: string; price?: number; notes?: string };

// The item's record, kept quiet at the end of the page: what's next, then
// every entry newest first as plain rows. Each entry edits or comes off in
// place; Select takes several off at once.
export function ItemHistory({
  item,
  onLog,
  onEditEvent,
  onRemoveEvent,
  onRemoveEvents,
}: {
  item: Item;
  onLog: () => void;
  onEditEvent: (eventId: string, input: EditInput) => Promise<void>;
  onRemoveEvent: (eventId: string) => void;
  onRemoveEvents: (eventIds: string[]) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const { confirm, dialog } = useConfirm();

  const entries = timelineEntries(item);
  const shown = expanded ? entries : entries.slice(0, PREVIEW);
  const groups = byYear(shown);
  const grouped = new Set(entries.map((e) => fromISO(e.date).getFullYear())).size > 1;
  const spent = item.history.filter((e) => isSpendEvent(e, item.currency));
  const total = spent.reduce((sum, e) => sum + e.price!, 0);
  const canLog = item.lifecycle === "active" && !isBankFed(item);

  function toggleSelecting() {
    setSelecting((s) => !s);
    setSelected(new Set());
  }

  async function removeOne(e: HistoryEvent) {
    const ok = await confirm(
      e.fromBank
        ? {
            title: "Take this charge off the item?",
            description: "It stays in your bank history and won't come back here on its own.",
            confirmLabel: "Take off",
            destructive: true,
          }
        : { title: "Delete this entry?", description: "This can't be undone.", confirmLabel: "Delete", destructive: true },
    );
    if (ok) onRemoveEvent(e.id);
  }

  async function removeSelected() {
    const n = selected.size;
    const ok = await confirm({
      title: `Delete ${n} ${n === 1 ? "entry" : "entries"}?`,
      description: "This can't be undone.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    onRemoveEvents([...selected]);
    toggleSelecting();
  }

  return (
    <DetailSection
      title="History"
      trailing={
        <span className="flex items-baseline gap-3">
          {total > 0 && `${formatPrice(total, item.currency)} since ${withYear(spent.at(-1)!.date)}`}
          {item.history.length > 1 && (
            <button type="button" onClick={toggleSelecting} className="font-medium text-accent">
              {selecting ? "Done" : "Select"}
            </button>
          )}
        </span>
      }
    >
      {dialog}
      <div className="flex flex-col text-callout text-muted-foreground">
        <Upcoming item={item} />

        {entries.length === 0 && (
          <p className="border-t border-border/60 py-3 text-footnote first:border-t-0">
            Nothing logged yet.{" "}
            {canLog ? (
              <button type="button" onClick={onLog} className="font-medium text-accent">
                Log the first one
              </button>
            ) : (
              "Your bank adds charges here as they come in."
            )}
          </p>
        )}

        {groups.map(({ year, entries: rows }) => (
          <div key={year}>
            {grouped && <p className="pt-4 pb-1 text-footnote font-medium text-faint">{year}</p>}
            {rows.map((entry) =>
              entry.kind === "lifecycle" ? (
                <Row key={entry.key}>
                  <span className="min-w-0 flex-1 truncate">
                    {shortDate(entry.date)} <span className="text-faint">· {entry.label}</span>
                    {entry.note && <span className="text-faint"> · {entry.note}</span>}
                  </span>
                </Row>
              ) : editingId === entry.event.id ? (
                <Row key={entry.event.id}>
                  <EventEditForm
                    event={entry.event}
                    currency={item.currency}
                    onSave={(input) => onEditEvent(entry.event.id, input)}
                    onDone={() => setEditingId(null)}
                  />
                </Row>
              ) : (
                <EventRow
                  key={entry.event.id}
                  item={item}
                  event={entry.event}
                  dated={grouped ? shortDate(entry.event.date) : withYear(entry.event.date)}
                  selecting={selecting}
                  selected={selected.has(entry.event.id)}
                  onToggle={() =>
                    setSelected((prev) => {
                      const next = new Set(prev);
                      if (next.has(entry.event.id)) next.delete(entry.event.id);
                      else next.add(entry.event.id);
                      return next;
                    })
                  }
                  onEdit={() => setEditingId(entry.event.id)}
                  onRemove={() => removeOne(entry.event)}
                />
              ),
            )}
          </div>
        ))}

        {entries.length > PREVIEW && (
          <button type="button" onClick={() => setExpanded((e) => !e)} className="self-start pt-3 text-footnote font-medium text-accent">
            {expanded ? "Show less" : `Show all ${entries.length}`}
          </button>
        )}

        {selecting && selected.size > 0 && (
          <Button
            variant="outline"
            size="sm"
            className="mt-3 self-start text-destructive"
            disabled={selected.size >= item.history.length}
            onClick={removeSelected}
          >
            <Trash2 />
            {selected.size >= item.history.length ? "Can't delete every entry" : `Delete ${selected.size}`}
          </Button>
        )}
      </div>
    </DetailSection>
  );
}

const PREVIEW = 6;

// The kind an item's own Log button records - shown without a label, since
// it's what almost every row is.
const USUAL_KIND: Record<ItemType, EventKind> = {
  consumable: "consumed",
  subscription: "renewal",
  durable: "replacement",
  obligation: "payment",
};

function Row({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("group flex min-h-10 items-center gap-3 border-t border-border/60 py-1", className)}>{children}</div>;
}

function EventRow({
  item,
  event: e,
  dated,
  selecting,
  selected,
  onToggle,
  onEdit,
  onRemove,
}: {
  item: Item;
  event: HistoryEvent;
  dated: string;
  selecting: boolean;
  selected: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  // The previous priced entry of the same kind, to show a price change.
  const index = item.history.indexOf(e);
  const before = item.history.slice(index + 1).find((p) => p.kind === e.kind && p.price != null);
  const changed = e.price != null && before && before.price !== e.price;

  return (
    <Row>
      {selecting && (
        <button
          type="button"
          disabled={!e.deletable}
          onClick={onToggle}
          aria-label={!e.deletable ? "This entry can't be deleted" : selected ? "Deselect entry" : "Select entry"}
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors disabled:opacity-40",
            selected ? "border-accent bg-accent text-accent-foreground" : "border-border text-transparent",
          )}
        >
          <Check className="size-3" />
        </button>
      )}
      <span className="min-w-0 flex-1 truncate">
        <span className="text-foreground/80">{dated}</span>
        {e.kind !== USUAL_KIND[item.type] && <span className="text-faint"> · {EVENT_LABELS[e.kind]}</span>}
        {e.notes && <span className="text-faint"> · {e.notes}</span>}
      </span>
      {!selecting && (
        <span className="flex shrink-0 items-center transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
          {/* A bank charge's date and amount are the bank's. */}
          {!e.fromBank && (
            <button type="button" aria-label="Edit entry" onClick={onEdit} className="rounded-md p-1 text-faint transition-colors hover:text-foreground">
              <Pencil className="size-3" />
            </button>
          )}
          {e.deletable && (
            <button
              type="button"
              aria-label={e.fromBank ? "Take charge off item" : "Delete entry"}
              onClick={onRemove}
              className="rounded-md p-1 text-faint transition-colors hover:text-destructive"
            >
              <Trash2 className="size-3" />
            </button>
          )}
        </span>
      )}
      {changed && <span className="text-footnote tabular-nums text-faint">was {formatPrice(before.price, before.currency)}</span>}
      {e.fromBank && <Landmark className="size-3.5 shrink-0 text-faint" aria-label="From your bank" />}
      {e.price != null && <span className="tabular-nums">{formatPrice(e.price, e.currency)}</span>}
    </Row>
  );
}

// What comes next, as the first row: the expected charge, or when one with
// nothing more due ends. Stock items have no fixed next date.
function Upcoming({ item }: { item: Item }) {
  const ending = openEnding(item);
  if (ending && (item.lifecycle === "ending" || item.lifecycle === "ended")) {
    return (
      <Row className="border-t-0">
        <span className="flex-1">
          {item.lifecycle === "ending" ? "Ends" : "Ended"} {withYear(ending.endsOn)}
          <span className="text-faint"> · nothing after</span>
        </span>
      </Row>
    );
  }
  if (hasStockRange(item) || !item.predictedNext) return null;
  const overdue = dueStatus(item)?.tone === "overdue";
  return (
    <Row className="border-t-0">
      <span className={cn("flex-1", overdue && "text-destructive")}>
        {overdue ? "Overdue since" : "Next"} {withYear(item.predictedNext)}
        {item.predictionConfidence === "estimated" && <span className="text-faint"> · estimated</span>}
      </span>
      {item.price != null && <span className="tabular-nums text-faint">{formatPrice(item.price, item.currency)}</span>}
    </Row>
  );
}

type LifecycleEntry = { kind: "lifecycle"; key: string; date: string; label: string; note?: string };
type TimelineEntry = { kind: "event"; date: string; event: HistoryEvent } | LifecycleEntry;

// History plus the item's breaks, newest first: when it was cancelled,
// when it ended, when it came back - each once it has happened. On a shared
// date the lifecycle change reads as the later thing.
function timelineEntries(item: Item): TimelineEntry[] {
  const words = END_WORDS[item.type];
  const todayISO = toISO(TODAY);
  const lifecycle: LifecycleEntry[] = item.endings.flatMap((e) => {
    const out: LifecycleEntry[] = [];
    if (e.resumesOn && e.resumesOn <= todayISO) out.push({ kind: "lifecycle", key: `${e.id}-resumed`, date: e.resumesOn, label: words.resumed });
    if (e.endsOn < todayISO) {
      out.push({ kind: "lifecycle", key: `${e.id}-ended`, date: e.endsOn, label: endedWord(item.type, e), note: e.cancelledOn ? undefined : e.notes });
    }
    if (e.cancelledOn) {
      out.push({
        kind: "lifecycle",
        key: `${e.id}-cancelled`,
        date: e.cancelledOn,
        label: "Marked cancelled",
        note: [`paid until ${shortDate(e.endsOn)}`, e.notes].filter(Boolean).join(" · "),
      });
    }
    return out;
  });
  const events: TimelineEntry[] = item.history.map((event) => ({ kind: "event", date: event.date, event }));
  return [...lifecycle, ...events].sort((a, b) => b.date.localeCompare(a.date));
}

function byYear(entries: TimelineEntry[]) {
  const groups: { year: number; entries: TimelineEntry[] }[] = [];
  for (const entry of entries) {
    const year = fromISO(entry.date).getFullYear();
    const last = groups.at(-1);
    if (last?.year === year) last.entries.push(entry);
    else groups.push({ year, entries: [entry] });
  }
  return groups;
}

// Each field of the entry saves on its own; Done just closes the editor.
function EventEditForm({
  event,
  currency,
  onSave,
  onDone,
}: {
  event: HistoryEvent;
  currency: string;
  onSave: (input: EditInput) => Promise<void>;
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
