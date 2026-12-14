"use client";

import { ChevronDown } from "lucide-react";
import { type ItemType, shortDate } from "@/lib/domain";
import { kindTint } from "@/lib/item-kinds";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { DateField } from "@/components/app/date-field";
import { numericInput } from "@/lib/numeric-input";

// Values you can tap right where they're read: a quiet tint at rest, a stronger one on hover.
const tokenClass =
  "inline-flex items-center gap-1 rounded-md bg-(--tint) px-1.5 py-0.5 text-foreground outline-none transition-[background-color,transform] duration-150 hover:bg-(--tint-hover) focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]";

function tokenStyle(kind: ItemType): React.CSSProperties {
  return { "--tint": kindTint(kind, 12), "--tint-hover": kindTint(kind, 24) } as React.CSSProperties;
}

export function InlineChoice<T extends string>({
  kind,
  value,
  options,
  onChange,
  ariaLabel,
}: {
  kind: ItemType;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  ariaLabel: string;
}) {
  const current = options.find((o) => o.value === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`${ariaLabel}: ${current?.label}`} className={tokenClass} style={tokenStyle(kind)}>
        {current?.label}
        <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-44">
        <DropdownMenuRadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// An optional date passes an empty value and says what that means in
// placeholder ("none"); it can be cleared back to it.
export function InlineDate({
  kind,
  value,
  onChange,
  ariaLabel,
  placeholder,
  min,
  yearsAhead,
  format = shortDate,
}: {
  kind: ItemType;
  value: string;
  onChange: (iso: string) => void;
  ariaLabel: string;
  placeholder?: string;
  min?: string;
  yearsAhead?: number;
  format?: (iso: string) => string;
}) {
  return (
    <DateField
      appearance="bare"
      ariaLabel={ariaLabel}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      clearable={placeholder !== undefined}
      min={min}
      yearsAhead={yearsAhead}
      format={format}
      className={cn(tokenClass, "outline-none focus-visible:ring-2 focus-visible:ring-ring")}
      style={tokenStyle(kind)}
    />
  );
}

// An optional number is null until typed, showing placeholder.
export function InlineNumber({
  kind,
  value,
  onChange,
  ariaLabel,
  min = 1,
  placeholder,
}: {
  kind: ItemType;
  value: number | null;
  onChange: (value: number) => void;
  ariaLabel: string;
  min?: number;
  placeholder?: string;
}) {
  const shown = value == null ? "" : String(value);
  return (
    <Input
      aria-label={ariaLabel}
      data-large-field
      value={shown}
      placeholder={placeholder}
      {...numericInput("integer", (v) => v !== "" && onChange(Math.max(min, Number(v) || min)))}
      style={{ ...tokenStyle(kind), width: `${(shown || placeholder || "").length + 1.6}ch` }}
      className={cn(
        tokenClass,
        "h-auto justify-center border-0 text-center text-title3 font-medium tabular-nums md:text-title3 dark:bg-(--tint) dark:hover:bg-(--tint-hover)",
      )}
    />
  );
}
