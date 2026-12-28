"use client";

import { Loader2, Search } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { withYear } from "@/lib/domain";

export interface PaymentOption {
  id: string;
  name: string;
  date: string | null;
  // As shown, sign and currency included.
  amount: string;
}

// Search the payments and pick one. payments is undefined while they load.
export function PaymentSearch({
  query,
  onQueryChange,
  payments,
  busy,
  onPick,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  payments: PaymentOption[] | undefined;
  busy: boolean;
  onPick: (id: string) => void;
}) {
  return (
    <>
      <InputGroup className="h-11 rounded-xl">
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupInput
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search payments"
          aria-label="Search payments"
          autoFocus
        />
      </InputGroup>
      <ul className="flex flex-col">
        {payments === undefined ? (
          <li className="flex items-center gap-2 py-3 text-footnote text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> Looking…
          </li>
        ) : payments.length === 0 ? (
          <li className="py-3 text-footnote text-muted-foreground">No payments match.</li>
        ) : (
          payments.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onPick(p.id)}
                className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left text-footnote transition-colors hover:bg-raised active:bg-raised"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-foreground">{p.name || "—"}</span>
                  <span className="text-caption text-muted-foreground">{p.date && withYear(p.date)}</span>
                </span>
                <span className="shrink-0 tabular-nums text-foreground">{p.amount}</span>
              </button>
            </li>
          ))
        )}
      </ul>
    </>
  );
}
