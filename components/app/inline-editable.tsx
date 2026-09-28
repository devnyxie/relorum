"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

// Notion-style "click the value, it becomes an input" editing - shared
// state machine for any single free-text/number value (Title, Price,
// Notes). Category needs its own sibling (InlineEditableSelect below)
// since commit-on-choose has no blur/Enter/Escape semantics to share.
export function InlineEditableText({
  value,
  displayValue,
  onSave,
  parse = (raw: string) => (raw.trim() === "" ? null : raw.trim()),
  placeholder,
  emptyLabel = "Add a value...",
  multiline = false,
  type = "text",
  prefix,
  className,
  ariaLabel,
}: {
  value: string;
  displayValue?: React.ReactNode;
  onSave: (next: string) => void;
  // Returns the value to save, or null to reject the edit (revert to
  // display without saving) - default rejects empty input.
  parse?: (raw: string) => string | null;
  placeholder?: string;
  emptyLabel?: string;
  multiline?: boolean;
  type?: "text" | "number" | "date";
  prefix?: React.ReactNode;
  className?: string;
  ariaLabel?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  // Escape sets this before blur fires (blur always follows a key-driven
  // unfocus), so the blur handler below knows to skip its own commit
  // instead of re-saving right after a cancel.
  const cancelling = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editing) {
      setDraft(value);
      const el = multiline ? textareaRef.current : inputRef.current;
      el?.focus();
      el?.select();
    }
  }, [editing, value, multiline]);

  function commit() {
    const parsed = parse(draft);
    if (parsed !== null && parsed !== value) onSave(parsed);
    setEditing(false);
  }

  function cancel() {
    cancelling.current = true;
    setEditing(false);
  }

  function handleBlur() {
    if (cancelling.current) {
      cancelling.current = false;
      return;
    }
    commit();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !multiline) {
      e.preventDefault();
      commit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancel();
    }
  }

  if (editing && multiline) {
    return (
      <textarea
        ref={textareaRef}
        value={draft}
        placeholder={placeholder}
        rows={3}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className={cn(
          "w-full resize-none rounded-md border border-accent bg-card px-2 py-1 text-foreground focus:outline-none",
          className,
        )}
      />
    );
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        type={type}
        value={draft}
        placeholder={placeholder}
        // Character-count width, not w-full - a single-line value (Title,
        // Price) should stay exactly as wide as what you're typing, the
        // same way the display button only takes up its own text's width.
        size={Math.max(draft.length, 1)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className={cn(
          "min-w-0 max-w-full rounded-md bg-transparent px-2 py-1 text-foreground focus:outline-none",
          className,
        )}
      />
    );
  }

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={() => setEditing(true)}
      className={cn(
        "rounded-md px-2 py-1 text-left transition-colors hover:bg-card",
        // Multiline content (Notes) wants the page's block width to read
        // comfortably; a short single-line value (Title, Price) should
        // only be as wide as its own text, not stretch the click/hover
        // target across the rest of a narrow property row.
        multiline ? "block w-full" : "inline-block max-w-full",
        !value && "text-faint",
        className,
      )}
    >
      {prefix}
      {displayValue ?? (value || emptyLabel)}
    </button>
  );
}

export function InlineEditableSelect({
  value,
  options,
  onSave,
  className,
  ariaLabel,
}: {
  value: string;
  options: { value: string; label: string }[];
  onSave: (next: string) => void;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => {
        if (e.target.value !== value) onSave(e.target.value);
      }}
      // A native <select>'s OS-level dropdown can report its closing
      // pointer event at coordinates that Base UI's Drawer resolves back
      // to elementFromPoint() as *outside* the popup, misreading it as a
      // swipe-to-dismiss start - this opts the control out of that check
      // entirely (see components/app/item-detail-sheet.tsx).
      data-base-ui-swipe-ignore
      className={cn(
        "inline-block max-w-full rounded-md bg-transparent px-2 py-1 text-left text-foreground transition-colors hover:bg-card focus:outline-none",
        className,
      )}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} className="bg-popover">
          {o.label}
        </option>
      ))}
    </select>
  );
}
