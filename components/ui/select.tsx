"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useFinePointer } from "@/lib/use-fine-pointer";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Combobox as ComboboxPrimitive } from "@base-ui/react";

export interface SelectOption<V extends string = string> {
  value: V;
  label: string;
  // Secondary text, right-aligned in the list (a code, a UTC offset).
  detail?: string;
  leading?: ReactNode;
  // Further terms a searchable select matches.
  keywords?: string[];
}

// field: a form control, sized like Input. pill: a compact toolbar control.
// plain: reads as the value itself, in label/value rows.
type Appearance = "field" | "pill" | "plain";

const LOOK: Record<Appearance, string> = {
  field:
    "h-8 pointer-coarse:h-11 w-full gap-2 rounded-lg border border-input bg-transparent pr-8 pl-2.5 text-base hover:bg-input/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30",
  pill: "gap-1 rounded-full border border-border py-1 pr-7 pl-3 text-caption text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
  plain:
    "-mx-1.5 rounded-md py-0.5 pr-6 pl-1.5 hover:bg-raised focus-visible:bg-raised aria-expanded:bg-raised",
};

const CHEVRON: Record<Appearance, string> = {
  field: "right-2.5 size-4 text-muted-foreground",
  pill: "right-2.5 size-3.5 text-faint",
  plain: "right-1.5 size-3 text-faint",
};

const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function matches(option: SelectOption, query: string): boolean {
  const q = fold(query.trim());
  return !q || [option.label, option.detail, option.value, ...(option.keywords ?? [])].some((t) => t && fold(t).includes(q));
}

// The app's one select. A menu with a mouse; the system picker on touch,
// where it's the better control. searchable lists (countries, currencies)
// open a popup with a search field everywhere.
export function Select<V extends string>({
  value,
  options,
  onChange,
  appearance = "field",
  searchable = false,
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  emptyText = "No matches",
  id,
  ariaLabel,
  disabled,
  className,
}: {
  value: V | "" | null;
  options: SelectOption<V>[];
  onChange: (value: V) => void;
  appearance?: Appearance;
  searchable?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  id?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}) {
  const finePointer = useFinePointer();
  const selected = options.find((o) => o.value === value) ?? null;
  const trigger = cn(
    "relative inline-flex max-w-full min-w-0 items-center text-left text-foreground transition-colors outline-none disabled:pointer-events-none disabled:opacity-50 has-[select:focus-visible]:ring-3 has-[select:focus-visible]:ring-ring/50",
    LOOK[appearance],
    className,
  );
  const shown = (
    <>
      <span className={cn("flex min-w-0 items-center gap-2 truncate", !selected && "text-muted-foreground")}>
        {selected?.leading}
        <span className="truncate">{selected?.label ?? placeholder}</span>
      </span>
      <ChevronDown className={cn("pointer-events-none absolute top-1/2 -translate-y-1/2", CHEVRON[appearance])} aria-hidden />
    </>
  );

  if (searchable) {
    return (
      <Combobox<SelectOption<V>>
        items={options}
        value={selected}
        onValueChange={(next) => next && onChange(next.value)}
        itemToStringLabel={(o) => o.label}
        isItemEqualToValue={(a, b) => a.value === b.value}
        filter={matches}
        autoHighlight
        disabled={disabled}
      >
        {/* Drawers swipe-dismiss on drag; let the trigger take the touch. */}
        <ComboboxPrimitive.Trigger id={id} aria-label={ariaLabel} data-base-ui-swipe-ignore="" className={trigger}>
          {shown}
        </ComboboxPrimitive.Trigger>
        {/* Room for a search field and a name, even under a short trigger
            (a currency code); it hangs from the trigger's end, the side a
            row's control sits on. */}
        <ComboboxContent align="end" className="w-max max-w-(--available-width) min-w-[max(var(--anchor-width),16rem)]">
          <ComboboxInput showTrigger={false} placeholder={searchPlaceholder} />
          <ComboboxEmpty>{emptyText}</ComboboxEmpty>
          <ComboboxList>
            {(o: SelectOption<V>) => (
              <ComboboxItem key={o.value} value={o} className="min-h-9">
                {o.leading}
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {o.detail && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{o.detail}</span>}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    );
  }

  if (finePointer) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger id={id} aria-label={ariaLabel} disabled={disabled} className={trigger}>
          {shown}
        </DropdownMenuTrigger>
        <DropdownMenuContent className="min-w-(--anchor-width)">
          <DropdownMenuRadioGroup value={value ?? ""} onValueChange={(next) => onChange(next as V)}>
            {options.map((o) => (
              <DropdownMenuRadioItem key={o.value} value={o.value}>
                {o.leading}
                {o.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  // The trigger is drawn as usual; the system select lies invisibly over it,
  // reaching past a small pill for a 44px touch target.
  return (
    <span className={trigger}>
      {shown}
      <select
        id={id}
        aria-label={ariaLabel}
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as V)}
        // A native select's closing pointer event can land "outside" a
        // Drawer's popup and read as a swipe to dismiss it.
        data-base-ui-swipe-ignore=""
        className={cn(
          "absolute inset-0 w-full cursor-pointer appearance-none opacity-0 focus:outline-none",
          appearance === "pill" && "-inset-y-2",
        )}
      >
        {!selected && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-popover text-foreground">
            {o.label}
          </option>
        ))}
      </select>
    </span>
  );
}
