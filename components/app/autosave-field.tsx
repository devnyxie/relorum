"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronsUpDown } from "lucide-react";
import { numericInput, type NumericKind } from "@/lib/numeric-input";
import { useSerialSave } from "@/lib/save";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useFinePointer } from "@/lib/use-fine-pointer";
import { cn } from "@/lib/utils";

// "field" draws the value as an input at rest (fill + border, so it reads as
// something to tap); "plain" is for headings like an item's name.
type Appearance = "field" | "plain";

const fieldRest = "rounded-lg border border-input bg-input/30 px-2.5 py-1.5 hover:bg-input/50";
const fieldEditing = "rounded-lg border border-accent/60 bg-input/30 px-2.5 py-1.5 focus:outline-none";

// The app's one-value edit (see lib/save.ts): click the value, it becomes
// an input, blur or Enter saves, Escape cancels. The new value shows right
// away and reverts if the save fails.
export function AutosaveText({
  value,
  format,
  onSave,
  parse = (raw: string) => (raw.trim() === "" ? null : raw.trim()),
  placeholder,
  emptyLabel = "Add a value...",
  multiline = false,
  numeric,
  prefix,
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
  prefix?: React.ReactNode;
  className?: string;
  ariaLabel?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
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
        className={cn(
          "w-full resize-none text-foreground",
          appearance === "field" ? fieldEditing : "rounded-md border border-accent bg-card px-2 py-1 focus:outline-none",
          className,
        )}
      />
    );
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        value={draft}
        placeholder={placeholder}
        // Character-count width, not w-full - a single-line value (Title,
        // Price) should stay exactly as wide as what you're typing, the
        // same way the display button only takes up its own text's width.
        size={Math.max(draft.length, 1)}
        {...(numeric ? numericInput(numeric, setDraft) : { onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDraft(e.target.value) })}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className={cn(
          "min-w-0 max-w-full text-foreground",
          appearance === "field"
            ? fieldEditing
            : "rounded-md bg-transparent px-2 py-1 ring-1 ring-accent/60 focus:outline-none",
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
        "text-left transition-colors",
        appearance === "field" ? fieldRest : "rounded-md px-2 py-1 hover:bg-card",
        // Multiline content (Notes) wants the page's block width to read
        // comfortably; a short single-line value (Title, Price) should
        // only be as wide as its own text, not stretch the click/hover
        // target across the rest of a narrow property row.
        multiline ? "block w-full" : "inline-block max-w-full",
        !shown && "text-faint",
        className,
      )}
    >
      {prefix}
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

type SelectOption = { value: string; label: string };

const SELECT_LOOK: Record<Appearance, string> = {
  field:
    "inline-flex max-w-full items-center rounded-lg border border-input bg-input/30 py-1.5 pl-2.5 pr-8 text-left text-foreground transition-colors hover:bg-input/50 focus:outline-none focus-visible:border-accent/60",
  // Reads as the value itself, in a list of label/value rows.
  plain:
    "-mx-1.5 inline-flex max-w-full items-center rounded-md bg-transparent py-0.5 pl-1.5 pr-6 text-left text-foreground transition-colors hover:bg-muted focus:outline-none focus-visible:bg-muted aria-expanded:bg-muted",
};

// The app's select: the system picker on touch, a menu with a mouse (by
// pointer, not width - see lib/use-fine-pointer.ts).
export function FieldSelect({
  value,
  options,
  onChange,
  placeholder,
  className,
  ariaLabel,
  appearance = "field",
}: {
  value: string;
  options: SelectOption[];
  onChange: (next: string) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  appearance?: Appearance;
}) {
  const finePointer = useFinePointer();
  const selected = options.find((o) => o.value === value);
  const selectLook = SELECT_LOOK[appearance];
  const chevron = (
    <ChevronsUpDown
      className={cn(
        "pointer-events-none absolute",
        appearance === "field" ? "right-2.5 size-3.5 text-muted-foreground" : "right-1.5 size-3 text-faint",
      )}
      aria-hidden
    />
  );

  if (finePointer) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={ariaLabel} className={cn(selectLook, "relative", className)}>
          <span className={cn("truncate", !selected && "text-muted-foreground")}>{selected?.label ?? placeholder}</span>
          {chevron}
        </DropdownMenuTrigger>
        <DropdownMenuContent className="min-w-(--anchor-width)">
          <DropdownMenuRadioGroup value={value} onValueChange={(next) => onChange(String(next))}>
            {options.map((o) => (
              <DropdownMenuRadioItem key={o.value} value={o.value}>
                {o.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <span className="relative inline-flex max-w-full items-center">
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        // A native <select>'s OS-level dropdown can report its closing
        // pointer event at coordinates that Base UI's Drawer resolves back
        // to elementFromPoint() as *outside* the popup, misreading it as a
        // swipe-to-dismiss start - this opts the control out of that check
        // entirely (see components/app/detail-sheet.tsx).
        data-base-ui-swipe-ignore
        className={cn(selectLook, "appearance-none truncate", className)}
      >
        {!selected && placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-popover">
            {o.label}
          </option>
        ))}
      </select>
      {chevron}
    </span>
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
}) {
  const [optimistic, setOptimistic] = useState<string | null>(null);
  const { queue } = useSerialSave(onSave);
  const shown = optimistic ?? value;
  return (
    <FieldSelect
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
