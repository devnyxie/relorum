"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { Check, ChevronDown, ListFilter, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { categoryColor, EDITABLE_CATEGORIES, UNCATEGORIZED_COLOR } from "@/lib/expense-categories";
import {
  activeFilterChips,
  clearFilters,
  DATE_PRESETS,
  hasActiveFilters,
  type ExpensesFilterState,
} from "@/lib/expenses-filters";
import { cn } from "@/lib/utils";
import { currencyAffix } from "@/lib/domain";
import { DateRangeField } from "@/components/app/date-field";
import { numericInput } from "@/lib/numeric-input";

const FILTER_CATEGORIES = [...EDITABLE_CATEGORIES, "Uncategorized"];

const triggerClass =
  "inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-caption text-muted-foreground transition-colors hover:text-foreground data-[active=true]:border-border-strong data-[active=true]:bg-raised data-[active=true]:text-foreground";

// Typed filters commit once typing pauses, so the URL and the request don't
// churn on every keystroke. Commits with the latest filters, not the ones
// from when typing started.
function useDebouncedDraft<T>(value: T, onCommit: (v: T) => void, delay = 300) {
  const valueKey = JSON.stringify(value);
  const [draft, setDraft] = useState(value);
  const [syncedKey, setSyncedKey] = useState(valueKey);
  if (syncedKey !== valueKey) {
    setSyncedKey(valueKey);
    setDraft(value);
  }
  const commit = useEffectEvent(onCommit);
  useEffect(() => {
    if (JSON.stringify(draft) === valueKey) return;
    const t = setTimeout(() => commit(draft), delay);
    return () => clearTimeout(t);
  }, [draft, valueKey, delay]);
  return [draft, setDraft] as const;
}

function DebouncedSearchInput({
  value,
  onCommit,
  grow,
}: {
  value: string;
  onCommit: (v: string) => void;
  grow?: boolean;
}) {
  const [draft, setDraft] = useDebouncedDraft(value, onCommit);

  return (
    <div
      className={cn(
        "flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-caption text-muted-foreground focus-within:border-border-strong focus-within:text-foreground",
        grow && "min-w-40 flex-1",
      )}
    >
      <Search className="size-3.5 shrink-0" />
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Search merchant or note…"
        aria-label="Search merchant or note"
        className="min-w-0 flex-1 bg-transparent placeholder:text-faint focus:outline-none"
      />
      {draft && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => setDraft("")}
          className="shrink-0 text-faint hover:text-foreground"
        >
          <X className="size-3" />
        </button>
      )}
    </div>
  );
}

function CategoryFilter({
  filters,
  onChange,
}: {
  filters: ExpensesFilterState;
  onChange: (next: ExpensesFilterState) => void;
}) {
  const active = filters.categories.length > 0;
  function toggle(category: string) {
    const next = filters.categories.includes(category)
      ? filters.categories.filter((c) => c !== category)
      : [...filters.categories, category];
    onChange({ ...filters, categories: next });
  }
  return (
    <Popover>
      <PopoverTrigger data-active={active} className={triggerClass}>
        Category{active ? ` · ${filters.categories.length}` : ""}
        <ChevronDown className="size-3" />
      </PopoverTrigger>
      <PopoverContent className="w-56">
        <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
          {FILTER_CATEGORIES.map((category) => (
            <label
              key={category}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-footnote text-foreground hover:bg-raised"
            >
              <Checkbox
                checked={filters.categories.includes(category)}
                onCheckedChange={() => toggle(category)}
              />
              <span
                className="size-2 shrink-0 rounded-full"
                style={{
                  backgroundColor:
                    category === "Uncategorized" ? UNCATEGORIZED_COLOR : categoryColor(category),
                }}
              />
              {category}
            </label>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export interface AccountOption {
  id: string;
  label: string;
}

// Only offered with more than one account - with one, it filters nothing.
function AccountFilter({
  accounts,
  filters,
  onChange,
}: {
  accounts: AccountOption[];
  filters: ExpensesFilterState;
  onChange: (next: ExpensesFilterState) => void;
}) {
  const active = filters.accounts.length > 0;
  function toggle(id: string) {
    const next = filters.accounts.includes(id) ? filters.accounts.filter((a) => a !== id) : [...filters.accounts, id];
    onChange({ ...filters, accounts: next });
  }
  return (
    <Popover>
      <PopoverTrigger data-active={active} className={triggerClass}>
        Account{active ? ` · ${filters.accounts.length}` : ""}
        <ChevronDown className="size-3" />
      </PopoverTrigger>
      <PopoverContent className="w-64">
        <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
          {accounts.map((account) => (
            <label
              key={account.id}
              className="flex items-center gap-2 rounded-md px-2 py-1.5 text-footnote text-foreground hover:bg-raised"
            >
              <Checkbox checked={filters.accounts.includes(account.id)} onCheckedChange={() => toggle(account.id)} />
              <span className="truncate">{account.label}</span>
            </label>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function DateRangeFilter({
  filters,
  onChange,
}: {
  filters: ExpensesFilterState;
  onChange: (next: ExpensesFilterState) => void;
}) {
  const active = Boolean(filters.dateFrom || filters.dateTo);
  const label = active
    ? filters.dateFrom && filters.dateTo
      ? `${filters.dateFrom} – ${filters.dateTo}`
      : filters.dateFrom || `Until ${filters.dateTo}`
    : "Date";
  return (
    <Popover>
      <PopoverTrigger data-active={active} className={triggerClass}>
        <span className="max-w-32 truncate sm:max-w-none">{label}</span>
        <ChevronDown className="size-3" />
      </PopoverTrigger>
      <PopoverContent className="w-64">
        <div className="flex flex-col gap-1">
          {DATE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => onChange({ ...filters, ...preset.range() })}
              className="rounded-md px-2 py-1.5 text-left text-footnote text-foreground hover:bg-raised"
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="mt-2 flex flex-col gap-2 border-t border-border pt-2">
          <DateRangeField
            idPrefix="filter-date"
            from={filters.dateFrom}
            to={filters.dateTo}
            onChange={({ from, to }) => onChange({ ...filters, dateFrom: from, dateTo: to })}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}

const DIRECTION_OPTIONS: { value: ExpensesFilterState["direction"]; label: string }[] = [
  { value: undefined, label: "In & out" },
  { value: "debit", label: "Money out" },
  { value: "credit", label: "Money in" },
];

function DirectionFilter({
  filters,
  onChange,
}: {
  filters: ExpensesFilterState;
  onChange: (next: ExpensesFilterState) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = DIRECTION_OPTIONS.find((o) => o.value === filters.direction) ?? DIRECTION_OPTIONS[0];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger data-active={filters.direction !== undefined} className={triggerClass}>
        {current.label}
        <ChevronDown className="size-3" />
      </PopoverTrigger>
      <PopoverContent className="w-44">
        <div className="flex flex-col gap-0.5">
          {DIRECTION_OPTIONS.map((option) => (
            <button
              key={option.label}
              type="button"
              onClick={() => {
                onChange({ ...filters, direction: option.value });
                setOpen(false);
              }}
              className="flex items-center justify-between rounded-md px-2 py-1.5 text-left text-footnote text-foreground hover:bg-raised"
            >
              {option.label}
              {option === current && <Check className="size-3.5 text-muted-foreground" />}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function AmountFilter({
  filters,
  onChange,
  currency,
}: {
  filters: ExpensesFilterState;
  onChange: (next: ExpensesFilterState) => void;
  currency: string;
}) {
  const [draft, setDraft] = useDebouncedDraft({ min: filters.amountMin, max: filters.amountMax }, ({ min, max }) =>
    onChange({ ...filters, amountMin: min, amountMax: max }),
  );
  const active = Boolean(filters.amountMin || filters.amountMax);
  const suffix = ` ${currencyAffix(currency).symbol}`;
  const label = active
    ? filters.amountMin && filters.amountMax
      ? `${filters.amountMin}–${filters.amountMax}${suffix}`
      : filters.amountMin
        ? `≥ ${filters.amountMin}${suffix}`
        : `≤ ${filters.amountMax}${suffix}`
    : "Amount";
  return (
    <Popover>
      <PopoverTrigger data-active={active} className={triggerClass}>
        {label}
        <ChevronDown className="size-3" />
      </PopoverTrigger>
      <PopoverContent className="w-64">
        <div className="flex items-center gap-2">
          <Input
            aria-label="Minimum amount"
            placeholder="Min"
            value={draft.min}
            {...numericInput("decimal", (v) => setDraft((d) => ({ ...d, min: v })))}
          />
          <span className="text-muted-foreground">–</span>
          <Input
            aria-label="Maximum amount"
            placeholder="Max"
            value={draft.max}
            {...numericInput("decimal", (v) => setDraft((d) => ({ ...d, max: v })))}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}

function FilterControls({
  accounts,
  filters,
  onChange,
  currency,
  stacked,
}: {
  accounts: AccountOption[];
  filters: ExpensesFilterState;
  onChange: (next: ExpensesFilterState) => void;
  currency: string;
  stacked?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-2", stacked ? "flex-col items-stretch" : "flex-wrap")}>
      <DateRangeFilter filters={filters} onChange={onChange} />
      {accounts.length > 1 && <AccountFilter accounts={accounts} filters={filters} onChange={onChange} />}
      <DirectionFilter filters={filters} onChange={onChange} />
      <CategoryFilter filters={filters} onChange={onChange} />
      <AmountFilter filters={filters} onChange={onChange} currency={currency} />
      <DebouncedSearchInput value={filters.q} onCommit={(q) => onChange({ ...filters, q })} grow={!stacked} />
    </div>
  );
}

export function TransactionsFilterBar({
  accounts,
  filters,
  onChange,
  currency,
}: {
  accounts: AccountOption[];
  filters: ExpensesFilterState;
  onChange: (next: ExpensesFilterState) => void;
  // What amounts compare in: the tab's own currency, or the display
  // currency when it mixes several.
  currency: string;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const chips = activeFilterChips(filters, (id) => accounts.find((a) => a.id === id)?.label ?? "Account");
  const active = hasActiveFilters(filters);

  return (
    <div className="flex flex-col gap-2 text-footnote">
      <div className="hidden sm:block">
        <FilterControls accounts={accounts} filters={filters} onChange={onChange} currency={currency} />
      </div>

      <div className="sm:hidden">
        <Button variant="outline" size="sm" onClick={() => setMobileOpen(true)}>
          <ListFilter className="size-3.5" />
          Filters
          {active && (
            <span className="ml-0.5 flex size-4 items-center justify-center rounded-full bg-accent text-caption2 text-accent-foreground">
              {chips.length}
            </span>
          )}
        </Button>
      </div>

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => onChange(chip.clear(filters))}
              className="flex items-center gap-1 rounded-full bg-raised px-2 py-0.5 text-caption2 text-muted-foreground transition-colors hover:text-foreground"
            >
              {chip.label}
              <X className="size-2.5" />
            </button>
          ))}
          <button
            type="button"
            onClick={() => onChange(clearFilters(filters))}
            className="text-caption2 text-faint underline-offset-2 hover:text-foreground hover:underline"
          >
            Clear all
          </button>
        </div>
      )}

      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Filters</DialogTitle>
            <DialogClose>
              <X className="size-4" />
            </DialogClose>
          </DialogHeader>
          <DialogBody>
            <FilterControls accounts={accounts} filters={filters} onChange={onChange} currency={currency} stacked />
          </DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  );
}
