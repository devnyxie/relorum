"use client";

import { cn } from "@/lib/utils";

export type ExpensesTab = { key: string; label: string };

// Expenses' tabs: the Overview (all of the user's money, in the primary
// currency) first unless hidden, then each bank in its own currency, then
// each manual account.
export function ExpensesTabs({
  tabs,
  active,
  onChange,
}: {
  tabs: ExpensesTab[];
  active: string;
  onChange: (key: string) => void;
}) {
  return (
    <nav aria-label="Accounts" className="-mx-6 mb-5 flex gap-1 overflow-x-auto border-b border-border px-5 [scrollbar-width:none]">
      {tabs.map((tab) => {
        const selected = tab.key === active;
        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => onChange(tab.key)}
            aria-current={selected ? "page" : undefined}
            className={cn(
              "relative shrink-0 px-3 py-2.5 text-footnote outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              selected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              selected && "after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full after:bg-foreground",
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </nav>
  );
}
