"use client";

import { useEffect, useState } from "react";
import { X, RefreshCw, Link2, Plus, Trash2 } from "lucide-react";
import {
  type Item,
  CATEGORIES,
  TYPE_META,
  EVENT_LABELS,
  LOG_ACTION_LABELS,
  agoLabel,
  shortDate,
  formatPrice,
} from "@/lib/jinsei";
import { getBankCounterparties, type BankCounterparty } from "@/lib/items-api";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { ItemIcon } from "./item-icon";

export function DetailPanel({
  item,
  onClose,
  onLog,
  onEdit,
  onDelete,
  onAddBankLink,
  onRemoveBankLink,
}: {
  item: Item;
  onClose: () => void;
  onLog: () => void;
  onEdit: (input: { name: string; category: string; notes?: string }) => void;
  onDelete: () => void;
  onAddBankLink: (input: { pattern: string; cleanName?: string }) => void;
  onRemoveBankLink: (linkId: string) => void;
}) {
  const meta = TYPE_META[item.type];
  const [editing, setEditing] = useState(false);
  const { user } = useAuth();
  const currency = user?.currency || "USD";
  const hasHistory = item.history.length > 0;

  return (
    <aside className="flex h-full w-[300px] shrink-0 flex-col border-l border-border bg-surface duration-200 animate-in slide-in-from-right">
      {/* Header */}
      <div className="relative border-b border-border p-5">
        <button
          type="button"
          aria-label="Close panel"
          onClick={onClose}
          className="absolute right-3 top-3 rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>

        <ItemIcon item={item} size="lg" />

        {editing ? (
          <EditForm
            item={item}
            onCancel={() => setEditing(false)}
            onSave={(input) => {
              onEdit(input);
              setEditing(false);
            }}
          />
        ) : (
          <>
            <h2 className="mt-3 text-[16px] font-medium text-foreground">{item.name}</h2>
            <div className="mt-2 flex items-center gap-2">
              <span
                className="rounded-full px-2 py-0.5 text-[11px] capitalize"
                style={{
                  backgroundColor: `color-mix(in oklab, ${meta.colorVar} 18%, transparent)`,
                  color: meta.colorVar,
                }}
              >
                {meta.label}
              </span>
              <span className="text-[12px] text-muted-foreground">{item.category}</span>
            </div>
          </>
        )}
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-3 gap-2 p-4">
        <Stat label="Avg interval" value={`${item.avgIntervalDays} days`} />
        <Stat label="Last logged" value={hasHistory ? agoLabel(item.lastLogged) : "No history yet"} />
        <Stat label="Predicted" value={shortDate(item.predictedNext)} />
      </div>

      {item.notes && !editing && (
        <p className="px-4 pb-2 text-[12px] leading-relaxed text-muted-foreground">{item.notes}</p>
      )}

      <BankLinksSection item={item} onAddBankLink={onAddBankLink} onRemoveBankLink={onRemoveBankLink} />

      {/* History */}
      <div className="min-h-0 flex-1 overflow-auto px-4">
        <h3 className="px-1 pb-2 pt-2 text-[11px] font-medium uppercase tracking-widest text-faint">
          History
        </h3>
        <ul>
          {item.history.map((e, i) => (
            <li
              key={e.id}
              className={cn(
                "flex items-center gap-3 py-2.5",
                i !== item.history.length - 1 && "border-b border-border",
              )}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-card">
                <RefreshCw className="h-3.5 w-3.5 text-muted-foreground" />
              </span>
              <div className="flex flex-1 flex-col">
                <span className="text-[13px] text-foreground">{EVENT_LABELS[e.kind]}</span>
                <span className="text-[11px] text-faint">{shortDate(e.date)}</span>
              </div>
              {e.price != null && (
                <span className="text-[12px] tabular-nums text-muted-foreground">
                  {formatPrice(e.price, currency)}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>

      {/* Actions */}
      <div className="flex flex-col gap-2 border-t border-border p-4">
        {item.bankLinked ? (
          <p className="flex items-center justify-center gap-1.5 py-2.5 text-[12px] text-muted-foreground">
            <Link2 className="h-3.5 w-3.5" />
            Tracked automatically from linked bank payments
          </p>
        ) : (
          <button
            type="button"
            onClick={onLog}
            className="w-full rounded-md bg-accent py-2.5 text-[13px] font-medium text-accent-foreground transition-opacity hover:opacity-90"
          >
            {LOG_ACTION_LABELS[item.type]}
          </button>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="flex-1 rounded-md py-2 text-[13px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
          >
            {editing ? "Cancel" : "Edit item"}
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm(`Delete "${item.name}"? This can't be undone.`)) onDelete();
            }}
            className="flex-1 rounded-md py-2 text-[13px] text-destructive transition-colors hover:bg-destructive/10"
          >
            Delete
          </button>
        </div>
      </div>
    </aside>
  );
}

function EditForm({
  item,
  onSave,
  onCancel,
}: {
  item: Item;
  onSave: (input: { name: string; category: string; notes?: string }) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [category, setCategory] = useState(item.category);
  const [notes, setNotes] = useState(item.notes ?? "");

  return (
    <div className="mt-3 flex flex-col gap-2">
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-[13px] text-foreground focus:border-accent focus:outline-none"
      />
      <select
        value={category}
        onChange={(e) => setCategory(e.target.value)}
        className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-[13px] text-foreground focus:border-accent focus:outline-none"
      >
        {CATEGORIES.map((c) => (
          <option key={c.id} value={c.name} className="bg-popover">
            {c.name}
          </option>
        ))}
      </select>
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        rows={2}
        placeholder="Notes (optional)"
        className="w-full resize-none rounded-md border border-border bg-card px-2.5 py-1.5 text-[13px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
      />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={name.trim().length === 0}
          onClick={() => onSave({ name: name.trim(), category, notes: notes.trim() || undefined })}
          className="flex-1 rounded-md bg-accent py-1.5 text-[12px] font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-md border border-border py-1.5 text-[12px] text-muted-foreground hover:bg-card"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function BankLinksSection({
  item,
  onAddBankLink,
  onRemoveBankLink,
}: {
  item: Item;
  onAddBankLink: (input: { pattern: string; cleanName?: string }) => void;
  onRemoveBankLink: (linkId: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<BankCounterparty[] | null>(null);

  useEffect(() => {
    if (!adding || suggestions !== null) return;
    getBankCounterparties()
      .then(setSuggestions)
      .catch(() => setSuggestions([]));
  }, [adding, suggestions]);

  const filtered = (suggestions ?? []).filter((s) =>
    s.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div className="border-t border-border px-4 py-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-medium uppercase tracking-widest text-faint">
          Linked bank payments
        </h3>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
          aria-label="Add linked payment"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      {item.bankLinks.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1.5">
          {item.bankLinks.map((link) => (
            <li
              key={link.id}
              className="flex items-center justify-between gap-2 rounded-md border border-border px-2.5 py-1.5"
            >
              <span className="min-w-0 flex-1 truncate text-[12px] text-foreground">
                {link.cleanName || link.pattern}
              </span>
              <button
                type="button"
                aria-label="Remove link"
                onClick={() => onRemoveBankLink(link.id)}
                className="shrink-0 text-muted-foreground transition-colors hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {adding && (
        <div className="mt-2 flex flex-col gap-2">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search or type a payee name…"
            className="w-full rounded-md border border-border bg-card px-2.5 py-1.5 text-[12px] text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
          />
          <div className="flex max-h-32 flex-col gap-1 overflow-y-auto">
            {filtered.map((s) => (
              <button
                key={s.pattern}
                type="button"
                onClick={() => {
                  onAddBankLink({ pattern: s.pattern, cleanName: s.name });
                  setAdding(false);
                  setQuery("");
                }}
                className="flex items-center justify-between rounded-md px-2 py-1.5 text-left text-[12px] text-foreground transition-colors hover:bg-card"
              >
                <span className="truncate">{s.name}</span>
                <span className="shrink-0 text-faint">{s.count}×</span>
              </button>
            ))}
          </div>
          {query.trim().length > 0 && !filtered.some((s) => s.name.toLowerCase() === query.trim().toLowerCase()) && (
            <button
              type="button"
              onClick={() => {
                onAddBankLink({ pattern: query.trim() });
                setAdding(false);
                setQuery("");
              }}
              className="rounded-md border border-dashed border-border px-2 py-1.5 text-left text-[12px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
            >
              Add custom pattern &quot;{query.trim()}&quot;
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-border p-2.5">
      <span className="text-[10px] uppercase tracking-wide text-faint">{label}</span>
      <span className="text-[13px] font-medium text-foreground">{value}</span>
    </div>
  );
}
