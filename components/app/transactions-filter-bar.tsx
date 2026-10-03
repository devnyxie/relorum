"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ListFilter, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { categoryColor, EDITABLE_CATEGORIES, UNCATEGORIZED_COLOR } from "@/lib/expense-categories";
import {
  activeFilterChips,
  DATE_PRESETS,
  hasActiveFilters,
  type ExpensesFilterState,
} from "@/lib/expenses-filters";
import { cn } from "@/lib/utils";

const FILTER_CATEGORIES = [...EDITABLE_CATEGORIES, "Uncategorized"];

const triggerClass =
  "inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-caption text-muted-foreground transition-colors hover:text-foreground data-[active=true]:border-border-strong data-[active=true]:bg-raised data-[active=true]:text-foreground";

// A single keystroke-driven text input committed 300ms after the user
// stops typing, so the URL/request doesn't churn on every character -
// the app's first debounce (see command-palette.tsx for the un-debounced
// precedent this deliberately differs from, since that one only filters
// an already-loaded in-memory list).
function DebouncedSearchInput({
  value,
  onCommit,
}: {
  value: string;
  onCommit: (v: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    if (draft === value) return;
    const t = setTimeout(() => onCommit(draft), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  return (
    <div className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-caption text-muted-foreground focus-within:border-border-strong focus-within:text-foreground">
      <Search className="size-3.5 shrink-0" />
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Search merchant…"
        className="w-28 bg-transparent placeholder:text-faint focus:outline-none sm:w-40"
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
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-footnote text-foreground hover:bg-card"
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
              className="rounded-md px-2 py-1.5 text-left text-footnote text-foreground hover:bg-card"
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-2 border-t border-border pt-2">
          <input
            type="date"
            value={filters.dateFrom}
            onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
            className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-caption text-foreground focus:border-accent focus:outline-none"
          />
          <span className="text-faint">–</span>
          <input
            type="date"
            value={filters.dateTo}
            onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
            className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-caption text-foreground focus:border-accent focus:outline-none"
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}

const DIRECTION_OPTIONS: { value: ExpensesFilterState["direction"]; label: string }[] = [
  { value: undefined, label: "All" },
  { value: "credit", label: "Money in" },
  { value: "debit", label: "Money out" },
];

function AmountFilter({
  filters,
  onChange,
}: {
  filters: ExpensesFilterState;
  onChange: (next: ExpensesFilterState) => void;
}) {
  const active = Boolean(filters.amountMin || filters.amountMax || filters.direction);
  const label = filters.amountMin || filters.amountMax
    ? filters.amountMin && filters.amountMax
      ? `${filters.amountMin}–${filters.amountMax}`
      : filters.amountMin
        ? `≥ ${filters.amountMin}`
        : `≤ ${filters.amountMax}`
    : "Amount";
  return (
    <Popover>
      <PopoverTrigger data-active={active} className={triggerClass}>
        {label}
        <ChevronDown className="size-3" />
      </PopoverTrigger>
      <PopoverContent className="w-64">
        <div className="flex items-center gap-2">
          <input
            type="number"
            inputMode="decimal"
            placeholder="Min"
            value={filters.amountMin}
            onChange={(e) => onChange({ ...filters, amountMin: e.target.value })}
            className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-caption text-foreground focus:border-accent focus:outline-none"
          />
          <span className="text-faint">–</span>
          <input
            type="number"
            inputMode="decimal"
            placeholder="Max"
            value={filters.amountMax}
            onChange={(e) => onChange({ ...filters, amountMax: e.target.value })}
            className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-caption text-foreground focus:border-accent focus:outline-none"
          />
        </div>
        <div className="mt-2 flex items-center rounded-full border border-border p-0.5">
          {DIRECTION_OPTIONS.map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => onChange({ ...filters, direction: opt.value })}
              className={cn(
                "flex-1 rounded-full py-1 text-caption2 transition-colors",
                filters.direction === opt.value
                  ? "bg-card text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function FilterControls({
  filters,
  onChange,
  stacked,
}: {
  filters: ExpensesFilterState;
  onChange: (next: ExpensesFilterState) => void;
  stacked?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-2", stacked ? "flex-col items-stretch" : "flex-wrap")}>
      <DebouncedSearchInput value={filters.q} onCommit={(q) => onChange({ ...filters, q })} />
      <CategoryFilter filters={filters} onChange={onChange} />
      <DateRangeFilter filters={filters} onChange={onChange} />
      <AmountFilter filters={filters} onChange={onChange} />
    </div>
  );
}

export function TransactionsFilterBar({
  filters,
  onChange,
}: {
  filters: ExpensesFilterState;
  onChange: (next: ExpensesFilterState) => void;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const chips = activeFilterChips(filters);
  const active = hasActiveFilters(filters);

  return (
    <div className="flex flex-col gap-2 border-b border-border/50 px-1 pb-3 text-footnote">
      <div className="hidden items-center gap-2 sm:flex">
        <FilterControls filters={filters} onChange={onChange} />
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
            onClick={() =>
              onChange({ ...filters, categories: [], q: "", dateFrom: "", dateTo: "", amountMin: "", amountMax: "", direction: undefined, reported: undefined })
            }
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
            <FilterControls filters={filters} onChange={onChange} stacked />
          </DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  );
}
