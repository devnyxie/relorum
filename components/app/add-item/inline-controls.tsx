"use client";

import { useRef } from "react";
import { ChevronDown } from "lucide-react";
import { type ItemType, shortDate } from "@/lib/domain";
import { kindTint } from "@/lib/item-kinds";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";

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

// Shows "Oct 14" instead of the browser's date field, with the native picker underneath.
export function InlineDate({ kind, value, onChange, ariaLabel }: { kind: ItemType; value: string; onChange: (iso: string) => void; ariaLabel: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <span className={cn(tokenClass, "relative focus-within:ring-2 focus-within:ring-ring")} style={tokenStyle(kind)}>
      {shortDate(value)}
      <Input
        ref={input}
        type="date"
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        onClick={() => input.current?.showPicker?.()}
        className="absolute inset-0 h-full w-full cursor-pointer border-0 p-0 opacity-0 focus-visible:ring-0"
      />
    </span>
  );
}

export function InlineNumber({
  kind,
  value,
  onChange,
  ariaLabel,
  min = 1,
}: {
  kind: ItemType;
  value: number;
  onChange: (value: number) => void;
  ariaLabel: string;
  min?: number;
}) {
  return (
    <Input
      type="number"
      inputMode="numeric"
      aria-label={ariaLabel}
      data-large-field
      min={min}
      value={value}
      onChange={(e) => onChange(Math.max(min, Number(e.target.value) || min))}
      style={{ ...tokenStyle(kind), width: `${String(value).length + 1.6}ch` }}
      className={cn(
        tokenClass,
        "h-auto justify-center border-0 text-center text-title3 font-medium tabular-nums [appearance:textfield] md:text-title3 dark:bg-(--tint) dark:hover:bg-(--tint-hover) [&::-webkit-inner-spin-button]:appearance-none",
      )}
    />
  );
}
