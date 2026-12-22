"use client";

import { useEffect, useRef, useState } from "react";
import { numericInput, type NumericKind } from "@/lib/numeric-input";
import { useSerialSave } from "@/lib/save";
import { Input } from "@/components/ui/input";
import { Select, type SelectOption } from "@/components/ui/select";
import { cn } from "@/lib/utils";

// "field" draws the value as an input at rest (fill + border, so it reads as
// something to tap), for values in rows. "plain" is for headings - a name,
// a big number - that read as text and show a field's outline on hover.
type Appearance = "field" | "plain";
const PLAIN_OUTSET = "-mx-2 max-w-[calc(100%+1rem)]";

// Room for about three digits, so a short value ("1") is still a fair
// target and a field you can see; padding and border on top.
const MIN_WIDTH: Record<Appearance, string> = {
  field: "min-w-[calc(3ch+1.25rem+2px)]",
  plain: "min-w-[calc(3ch+1rem+2px)]",
};

const LOOK: Record<Appearance, { rest: string; editing: string }> = {
  field: {
    rest: "rounded-lg border border-input bg-input/30 px-2.5 py-1.5 hover:bg-input/50",
    editing: "rounded-lg border border-accent/60 bg-input/30 px-2.5 py-1.5 outline-none",
  },
  // One box in all three states, so nothing shifts. It hangs out past the
  // text by its padding, so the text lines up with its neighbours; the
  // width cap allows for that overhang, or the value truncates early.
  plain: {
    rest: "rounded-md border border-transparent px-2 py-1 hover:border-input hover:bg-raised focus-visible:border-input focus-visible:bg-raised",
    editing: "rounded-md border border-ring bg-raised px-2 py-1 ring-3 ring-ring/50 outline-none",
  },
};

// A heading value that opens its own editor, looking like a plain AutosaveText.
export const editableValueClass = cn(LOOK.plain.rest, PLAIN_OUTSET, "text-left outline-none transition-colors");

// The app's one-value edit (see lib/save.ts): click the value, it becomes
// an input, blur or Enter saves, Escape cancels. The new value shows right away and reverts if the save
// fails.
export function AutosaveText({
  value,
  format,
  onSave,
  parse = (raw: string) => (raw.trim() === "" ? null : raw.trim()),
  placeholder,
  emptyLabel = "Add a value...",
  multiline = false,
  numeric,
  className,
  ariaLabel,
  appearance = "field",
}: {
  appearance?: Appearance;
  value: string;
  // How a non-empty value reads at rest (e.g. as money).
  format?: (value: string) => React.ReactNode;
  onSave: (next: string) => Promise<unknown>;
  // Returns the value to save, or null to reject the edit (revert to
  // display without saving) - default rejects empty input.
  parse?: (raw: string) => string | null;
  placeholder?: string;
  emptyLabel?: string;
  multiline?: boolean;
  numeric?: NumericKind;
  className?: string;
  ariaLabel?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  // The value's width when clicked: the field opens at least that wide, so
  // a formatted value ("zł 17.99") doesn't shrink to its raw digits.
  const [openWidth, setOpenWidth] = useState<number>();
  const [optimistic, setOptimistic] = useState<string | null>(null);
  const { queue } = useSerialSave(onSave);
  const shown = optimistic ?? value;
  // Escape sets this before blur fires (blur always follows a key-driven
  // unfocus), so the blur handler below knows to skip its own commit
  // instead of re-saving right after a cancel.
  const cancelling = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editing) {
      setDraft(shown);
      const el = multiline ? textareaRef.current : inputRef.current;
      el?.focus();
      el?.select();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, multiline]);

  function commit() {
    const parsed = parse(draft);
    if (parsed !== null && parsed !== shown) {
      setOptimistic(parsed);
      queue(parsed).then(() => setOptimistic(null));
    }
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
        className={cn(LOOK[appearance].editing, "w-full resize-none text-foreground", className)}
      />
    );
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        value={draft}
        placeholder={placeholder}
        // As wide as what's typed, like the value it replaces.
        size={Math.max(draft.length, 1)}
        {...(numeric ? numericInput(numeric, setDraft) : { onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDraft(e.target.value) })}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        style={{ minWidth: openWidth }}
        className={cn(
          LOOK[appearance].editing,
          MIN_WIDTH[appearance],
          "text-foreground",
          appearance === "plain" ? PLAIN_OUTSET : "max-w-full",
          className,
        )}
      />
    );
  }

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={(e) => {
        setOpenWidth(e.currentTarget.offsetWidth);
        setEditing(true);
      }}
      className={cn(
        LOOK[appearance].rest,
        "text-left outline-none transition-colors",
        multiline
          ? "block w-full whitespace-pre-wrap"
          : cn("inline-block truncate", MIN_WIDTH[appearance], appearance === "plain" ? PLAIN_OUTSET : "max-w-full"),
        !shown && "text-faint",
        className,
      )}
    >
      {shown ? (format ? format(shown) : shown) : emptyLabel}
    </button>
  );
}

// An always-visible input (settings forms) with AutosaveText's rules:
// blur or Enter saves, Escape or a failed save reverts.
export function AutosaveInput({
  value,
  onSave,
  parse = (raw: string) => (raw.trim() === "" ? null : raw.trim()),
  numeric,
  as: Field = Input,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "onBlur"> & {
  value: string;
  onSave: (next: string) => Promise<unknown>;
  parse?: (raw: string) => string | null;
  numeric?: NumericKind;
  // InputGroupInput inside an InputGroup.
  as?: React.ComponentType<React.ComponentProps<typeof Input>>;
}) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  const { queue } = useSerialSave(onSave);

  useEffect(() => {
    if (!focused) setDraft(value);
  }, [value, focused]);

  async function commit() {
    const parsed = parse(draft);
    if (parsed === null) return setDraft(value);
    setDraft(parsed);
    if (parsed !== value && !(await queue(parsed))) setDraft(value);
  }

  return (
    <Field
      {...props}
      value={draft}
      {...(numeric ? numericInput(numeric, setDraft) : { onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDraft(e.target.value) })}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape") {
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

// Saves the moment an option is picked.
export function AutosaveSelect({
  value,
  onSave,
  ...props
}: {
  value: string;
  options: SelectOption[];
  onSave: (next: string) => Promise<unknown>;
  className?: string;
  ariaLabel?: string;
  appearance?: "field" | "plain";
}) {
  const [optimistic, setOptimistic] = useState<string | null>(null);
  const { queue } = useSerialSave(onSave);
  const shown = optimistic ?? value;
  return (
    <Select
      {...props}
      value={shown}
      onChange={(next) => {
        if (next === shown) return;
        setOptimistic(next);
        queue(next).then(() => setOptimistic(null));
      }}
    />
  );
}
