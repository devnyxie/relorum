"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { previewItemBinding, type BindingPreview, type ItemBinding } from "@/lib/items-api";
import { formatPrice } from "@/lib/domain";
import { EDITABLE_CATEGORIES, categoryColor } from "@/lib/expense-categories";
import { Field } from "./item-form-field";

// Shared by add-item-modal.tsx (stages the pick into a name/type/category
// form before creating a new item) and link-payment-modal.tsx (commits
// immediately onto an already-existing item) - onSelect fires the same way
// either way, the two callers just differ in what they do with it.
export function CategoryBindingPicker({
  onSelect,
}: {
  onSelect: (binding: ItemBinding, label: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border/60 bg-card/30 p-2">
      {EDITABLE_CATEGORIES.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onSelect({ kind: "category", category: c }, c)}
          className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-footnote text-foreground transition-[background-color,transform] hover:bg-raised active:scale-[0.98]"
        >
          {/* Same categorical color each category already owns in the
              Expenses charts (lib/expense-categories.ts) - a dot here, not a
              new icon set, so this row reads as "the same category"
              everywhere it shows up, not a second taxonomy. */}
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: categoryColor(c) }} />
          <span className="min-w-0 flex-1 truncate">{c}</span>
        </button>
      ))}
    </div>
  );
}

export function KeywordBindingPicker({
  onSelect,
  currency,
  submitLabel,
  autoFocusSearch,
}: {
  onSelect: (binding: ItemBinding, label: string) => void;
  currency: string;
  submitLabel: string;
  // Only true on desktop width - autofocusing on mobile pops the keyboard
  // and jumps the viewport the instant this tab is opened.
  autoFocusSearch: boolean;
}) {
  const [keyword, setKeyword] = useState("");
  const [preview, setPreview] = useState<BindingPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Live match-count preview as the user types a keyword pattern - the main
  // safety net against a typo'd or too-broad pattern, since it's easy to
  // write one that silently matches nothing (or far too much) and only find
  // out after the item is already bound. Debounced, and stale responses are
  // discarded (a fast typist can otherwise have an older, shorter query's
  // response land after a newer one).
  useEffect(() => {
    if (keyword.trim().length < 2) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    const timer = setTimeout(() => {
      previewItemBinding({ kind: "keyword", keyword: keyword.trim() })
        .then((p) => {
          if (!cancelled) setPreview(p);
        })
        .catch(() => {
          if (!cancelled) setPreview(null);
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [keyword]);

  return (
    <>
      <Field label="Keyword">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
          <input
            autoFocus={autoFocusSearch}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="e.g. netflix, uber, ikea…"
            className="w-full rounded-md border border-border bg-card py-2 pr-3 pl-9 text-footnote text-foreground placeholder:text-faint focus:border-accent focus:outline-none"
          />
        </div>
      </Field>
      {keyword.trim().length >= 2 && (
        <div className="rounded-md border border-border bg-card/40 px-3 py-2 text-caption">
          {previewLoading ? (
            <span className="text-faint">Checking matches…</span>
          ) : preview && preview.occurrenceCount > 0 ? (
            <div className="flex flex-col gap-1">
              <span className="text-foreground">
                {preview.occurrenceCount} match{preview.occurrenceCount === 1 ? "" : "es"} · avg{" "}
                {formatPrice(preview.amountMean, currency)}
              </span>
              <ul className="flex flex-col gap-0.5 text-faint">
                {preview.samples.slice(0, 3).map((s, i) => (
                  <li key={i} className="truncate">
                    {s.displayName || "Unnamed"} · {formatPrice(s.amount, currency)}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <span className="text-faint">
              No matching transactions yet - the item can still be created and will pick up future matches.
            </span>
          )}
        </div>
      )}
      <button
        type="button"
        disabled={keyword.trim().length === 0}
        onClick={() => onSelect({ kind: "keyword", keyword: keyword.trim() }, keyword.trim())}
        className="self-start rounded-md bg-accent px-3 py-1.5 text-caption font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        {submitLabel}
      </button>
    </>
  );
}
