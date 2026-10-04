"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

// iOS-style segmented control: a small set of mutually exclusive options,
// all visible at once, one tap to switch. Built on shadcn's ToggleGroup, so
// pressed state, roving focus and arrow-key navigation come from Base UI;
// this wrapper only pins it to single-select and the app's segment look.
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  ariaLabel: string;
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
          className="h-9 rounded-lg px-2 text-footnote text-muted-foreground hover:bg-transparent hover:text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
