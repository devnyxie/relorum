"use client";

import { cn } from "@/lib/utils";

// colors: the tab's accounts' colours, one dot each; the Overview has none.
export type ExpensesTab = { key: string; label: string; colors?: string[] };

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
              "relative flex shrink-0 items-center gap-1.5 px-3 py-2.5 text-footnote rounded-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
              selected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              selected && "after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full after:bg-foreground",
            )}
          >
            {tab.colors && tab.colors.length > 0 && <AccountDots colors={tab.colors} />}
            {tab.label}
          </button>
        );
      })}
    </nav>
  );
}

function AccountDots({ colors }: { colors: string[] }) {
  return (
    <span className="flex -space-x-0.5" aria-hidden>
      {[...new Set(colors)].map((color) => (
        <span key={color} className="size-2 rounded-full ring-1 ring-background" style={{ backgroundColor: color }} />
      ))}
    </span>
  );
}
