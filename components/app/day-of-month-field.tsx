"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { pickerFieldClass } from "@/components/app/date-field";
import { DAY_OPTIONS, ordinal } from "@/lib/goal-pace";
import { useFinePointer } from "@/lib/use-fine-pointer";
import { cn } from "@/lib/utils";

// A recurring day of the month, 1-28 by default so it exists every month.
// With a mouse it's a grid of days; on touch the native select opens the
// system wheel - same split as DateField.
export function DayOfMonthField({
  value,
  onChange,
  ariaLabel,
  id,
  className,
  days = DAY_OPTIONS,
  hint = "Up to the 28th, so it lands in every month.",
}: {
  value: number;
  onChange: (day: number) => void;
  ariaLabel: string;
  id?: string;
  className?: string;
  days?: number[];
  hint?: string;
}) {
  const finePointer = useFinePointer();
  const [open, setOpen] = useState(false);

  if (!finePointer) {
    return (
      <NativeSelect
        id={id}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value, 10))}
        className={className}
        data-base-ui-swipe-ignore
      >
        {days.map((d) => (
          <NativeSelectOption key={d} value={d}>
            {ordinal(d)} of the month
          </NativeSelectOption>
        ))}
      </NativeSelect>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger id={id} aria-label={ariaLabel} className={cn(pickerFieldClass, className)}>
        <span className="min-w-0 flex-1 truncate">{ordinal(value)} of the month</span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </PopoverTrigger>
      <PopoverContent className="w-auto p-2">
        <div role="radiogroup" aria-label={ariaLabel} className="grid grid-cols-7 gap-1">
          {days.map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={d === value}
              autoFocus={d === value}
              onClick={() => {
                if (d !== value) onChange(d);
                setOpen(false);
              }}
              className={cn(
                "flex size-8 items-center justify-center rounded-md text-sm tabular-nums outline-none transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring",
                d === value && "bg-accent text-accent-foreground hover:bg-accent",
              )}
            >
              {d}
            </button>
          ))}
        </div>
        <p className="mt-2 max-w-60 px-1 text-caption text-muted-foreground">
          {hint}
        </p>
      </PopoverContent>
    </Popover>
  );
}
