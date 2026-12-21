"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

// iOS-style segmented control: a small set of mutually exclusive options,
// all visible at once, one tap to switch. Built on shadcn's ToggleGroup, so
// pressed state, roving focus and arrow-key navigation come from Base UI;
// this wrapper only pins it to single-select and the app's segment look.
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  accent = false,
}: {
  value: T;
  options: { value: T; label: string; count?: number }[];
  onChange: (value: T) => void;
  ariaLabel: string;
  accent?: boolean;
}) {
  return (
    <ToggleGroup
      value={[value]}
      // Single-select with no empty state: tapping the active segment would
      // otherwise toggle it off and report no value.
      onValueChange={(next) => {
        const picked = next[0] as T | undefined;
        if (picked !== undefined && picked !== value) onChange(picked);
      }}
      aria-label={ariaLabel}
      spacing={1}
      className="grid w-full gap-1 rounded-xl bg-muted/60 p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          className={cn(
            "h-9 rounded-lg px-2 text-footnote text-muted-foreground hover:bg-transparent hover:text-muted-foreground",
            accent
              ? "aria-pressed:bg-accent aria-pressed:text-accent-foreground aria-pressed:hover:bg-accent aria-pressed:hover:text-accent-foreground"
              : "aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm",
          )}
        >
          {option.label}
          {option.count != null && <span className="tabular-nums opacity-55">{option.count}</span>}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
