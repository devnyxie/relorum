"use client";

import type { ReactNode } from "react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  ComboboxValue,
} from "@/components/ui/combobox";
import { cn } from "@/lib/utils";

export interface SearchableOption {
  value: string;
  label: string;
  /** Secondary text shown right-aligned, e.g. a code or UTC offset. */
  detail?: string;
  leading?: ReactNode;
  /** Extra terms the search matches besides label and detail. */
  keywords?: string[];
}

const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function matches(option: SearchableOption, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  return [option.label, option.detail, option.value, ...(option.keywords ?? [])]
    .some((term) => term && fold(term).includes(q));
}

// A select for lists long enough that people want to type: a select-style
// trigger opening a popup with a search field.
export function SearchableSelect({
  id,
  options,
  value,
  onChange,
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  emptyText = "No matches",
  disabled,
  className,
}: {
  id?: string;
  options: SearchableOption[];
  value: string | null;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
}) {
  const selected = options.find((o) => o.value === value) ?? null;

  return (
    <Combobox<SearchableOption>
      items={options}
      value={selected}
      onValueChange={(next) => next && onChange(next.value)}
      itemToStringLabel={(o) => o.label}
      isItemEqualToValue={(a, b) => a.value === b.value}
      filter={matches}
      autoHighlight
      disabled={disabled}
    >
      <ComboboxTrigger
        id={id}
        // Drawers swipe-dismiss on drag; let the trigger take the touch.
        data-base-ui-swipe-ignore=""
        className={cn(
          "flex h-11 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-input bg-transparent pr-2.5 pl-2.5 text-left text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 dark:hover:bg-input/50",
          className,
        )}
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          <ComboboxValue>
            {(o: SearchableOption | null) =>
              o ? (
                <>
                  {o.leading}
                  <span className="truncate">{o.label}</span>
                </>
              ) : (
                <span className="text-muted-foreground">{placeholder}</span>
              )
            }
          </ComboboxValue>
        </span>
      </ComboboxTrigger>
      <ComboboxContent>
        <ComboboxInput showTrigger={false} placeholder={searchPlaceholder} />
        <ComboboxEmpty>{emptyText}</ComboboxEmpty>
        <ComboboxList>
          {(o: SearchableOption) => (
            <ComboboxItem key={o.value} value={o} className="min-h-9">
              {o.leading}
              <span className="min-w-0 flex-1 truncate">{o.label}</span>
              {o.detail && (
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {o.detail}
                </span>
              )}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
