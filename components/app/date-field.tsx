"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { CalendarDays, X } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { JumpCalendar } from "@/components/app/jump-calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { fromISO, toISO } from "@/lib/domain";
import { useFinePointer } from "@/lib/use-fine-pointer";
import { cn } from "@/lib/utils";

// Date picking, one way across the app: the value is always a "YYYY-MM-DD"
// string ("" for none). With a mouse it opens a calendar popover; on touch
// the same trigger hides a native date input, so the system picker opens.
// A clearable field shows its own clear button: native pickers don't all
// offer one.

export function longDate(iso: string): string {
  return fromISO(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

// Shared by the app's picker fields so a date and a day-of-month read alike.
export const pickerFieldClass =
  "flex h-8 pointer-coarse:h-11 w-full min-w-0 items-center gap-2 rounded-lg border border-input px-2.5 text-left text-base outline-none transition-colors hover:bg-input/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 has-disabled:pointer-events-none has-disabled:opacity-50 md:text-sm dark:bg-input/30";

type TriggerLook = {
  // "field" looks like an input; "bare" leaves all styling to className/style.
  appearance?: "field" | "bare";
  className?: string;
  style?: CSSProperties;
};

function TriggerContent({
  label,
  empty,
  appearance,
  icon,
}: {
  label: ReactNode;
  empty: boolean;
  appearance: "field" | "bare";
  icon: boolean;
}) {
  if (appearance === "bare") return <>{label}</>;
  return (
    <>
      <span className={cn("min-w-0 flex-1 truncate", empty && "text-muted-foreground")}>{label}</span>
      {icon && <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
    </>
  );
}

// Sits where the calendar icon would, outside the trigger: a button can't
// nest in the popover's trigger, and on touch it has to sit above the
// invisible native input.
function ClearButton({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClear}
      className="absolute inset-y-0 right-0 z-10 flex w-9 items-center justify-center rounded-r-lg text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:w-11"
    >
      <X className="size-4" aria-hidden />
    </button>
  );
}

export function DateField({
  value,
  onChange,
  ariaLabel,
  id,
  min,
  max,
  placeholder = "Pick a date",
  clearable = false,
  disabled = false,
  yearsAhead,
  format = longDate,
  appearance = "field",
  className,
  style,
}: TriggerLook & {
  value: string;
  onChange: (iso: string) => void;
  ariaLabel: string;
  id?: string;
  min?: string;
  max?: string;
  placeholder?: string;
  clearable?: boolean;
  disabled?: boolean;
  format?: (iso: string) => ReactNode;
  // How many years ahead the calendar can go (a far-off save-by date).
  yearsAhead?: number;
}) {
  const finePointer = useFinePointer();
  const [open, setOpen] = useState(false);
  const label = value ? format(value) : placeholder;
  const field = appearance === "field";
  const inlineClear = field && clearable && value !== "" && !disabled;
  const content = <TriggerContent label={label} empty={!value} appearance={appearance} icon={!inlineClear} />;
  // A field's className sizes its wrapper; a bare trigger takes it itself.
  const triggerClass = field ? cn(pickerFieldClass, inlineClear && "pr-9 pointer-coarse:pr-11") : className;
  const triggerStyle = field ? undefined : style;
  const withClear = (trigger: ReactNode) =>
    field ? (
      <div className={cn("relative", className)} style={style}>
        {trigger}
        {inlineClear && <ClearButton label={`Clear ${ariaLabel.toLowerCase()}`} onClear={() => onChange("")} />}
      </div>
    ) : (
      trigger
    );

  if (!finePointer) {
    return withClear(
      <span className={cn("relative focus-within:ring-2 focus-within:ring-ring", triggerClass)} style={triggerStyle}>
        {content}
        <input
          id={id}
          type="date"
          aria-label={ariaLabel}
          disabled={disabled}
          value={value}
          min={min}
          max={max}
          onChange={(e) => (e.target.value || clearable) && onChange(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </span>,
    );
  }

  const selected = value ? fromISO(value) : undefined;
  return withClear(
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger id={id} aria-label={ariaLabel} disabled={disabled} className={triggerClass} style={triggerStyle}>
        {content}
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0">
        <JumpCalendar
          mode="single"
          startMonth={min ? fromISO(min) : undefined}
          endMonth={max ? fromISO(max) : yearsAhead ? new Date(new Date().getFullYear() + yearsAhead, 11) : undefined}
          selected={selected}
          defaultMonth={selected}
          disabled={[...(min ? [{ before: fromISO(min) }] : []), ...(max ? [{ after: fromISO(max) }] : [])]}
          onSelect={(day) => {
            if (!day) return;
            onChange(toISO(day));
            setOpen(false);
          }}
          autoFocus
        />
        {clearable && value && !field && (
          <div className="border-t border-border p-1.5">
            <button
              type="button"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
              className="w-full rounded-md px-2 py-1.5 text-footnote text-muted-foreground hover:bg-raised hover:text-foreground"
            >
              Clear date
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>,
  );
}

// A from/to pair. With a mouse it's one range calendar; on touch it's two
// native fields, since system pickers have no range mode.
export function DateRangeField({
  from,
  to,
  onChange,
  idPrefix,
}: {
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
  idPrefix: string;
}) {
  const finePointer = useFinePointer();

  if (!finePointer) {
    return (
      <div className="flex flex-col gap-2">
        <DateField
          id={`${idPrefix}-from`}
          ariaLabel="From"
          placeholder="From"
          clearable
          value={from}
          max={to || undefined}
          onChange={(iso) => onChange({ from: iso, to })}
        />
        <DateField
          id={`${idPrefix}-to`}
          ariaLabel="To"
          placeholder="To"
          clearable
          value={to}
          min={from || undefined}
          onChange={(iso) => onChange({ from, to: iso })}
        />
      </div>
    );
  }

  return <RangeCalendar from={from} to={to} onChange={onChange} />;
}

// Two clicks make a range: the first day is held locally (and shown) until
// the second, so the caller only ever sees a complete range.
function RangeCalendar({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
}) {
  const [anchor, setAnchor] = useState<Date | null>(null);
  const committed: DateRange | undefined =
    from || to ? { from: from ? fromISO(from) : undefined, to: to ? fromISO(to) : undefined } : undefined;
  const selected = anchor ? { from: anchor, to: undefined } : committed;

  return (
    <div className="flex flex-col gap-1">
      <JumpCalendar
        mode="range"
        selected={selected}
        defaultMonth={committed?.to ?? committed?.from}
        onSelect={(_, day) => {
          if (!anchor) {
            setAnchor(day);
            return;
          }
          const [start, end] = anchor <= day ? [anchor, day] : [day, anchor];
          setAnchor(null);
          onChange({ from: toISO(start), to: toISO(end) });
        }}
        className="p-0"
      />
      <p className="px-1 text-caption tabular-nums text-muted-foreground">
        {anchor
          ? "Now pick the last day"
          : from || to
            ? `${from ? longDate(from) : "…"} – ${to ? longDate(to) : "…"}`
            : "Pick the first and last day"}
      </p>
    </div>
  );
}
