"use client";

import { useState } from "react";
import { ChevronRight, ListChecks, Repeat, Search, Store, X } from "lucide-react";
import { formatPrice, shortDate, type Item, type ItemRule } from "@/lib/domain";
import type { BankPayee } from "@/lib/items-api";
import { accountScope } from "@/lib/bank-picks";
import { bestMatches, linkedHere, searchPayees } from "@/lib/payee-match";
import { every, ruleDetail, ruleLabel, takesEverything, times } from "@/lib/payee-text";
import { useSeveralAccounts } from "@/lib/use-several-accounts";
import { cn } from "@/lib/utils";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { PayeeIcon } from "../payee-icon";

// One line on what a payee is: its one repeating payment, else how often
// and how lately it's been paid.
function summary(payee: BankPayee, itemId: string): string {
  if (linkedHere(payee, itemId)) return "Linked here";
  const [bill] = payee.bills;
  if (bill && payee.bills.length === 1 && payee.amounts.length === 0) {
    return `${formatPrice(bill.amount, payee.currency)} ${every(bill.avgIntervalDays)}`;
  }
  return `${times(payee.chargeCount, "charge")} · last ${shortDate(payee.lastSeen)}`;
}

export function PayeeBrowser({
  item,
  payees,
  selectedKey,
  autoFocus,
  onSelect,
  onUnfollow,
}: {
  item: Item;
  // null while loading.
  payees: BankPayee[] | null;
  selectedKey: string | null;
  autoFocus: boolean;
  onSelect: (payee: BankPayee) => void;
  onUnfollow: (ruleId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const searching = query.trim() !== "";
  const results = payees ? searchPayees(payees, query) : [];
  const matches = payees && !searching ? bestMatches(item, payees) : [];
  const rest = searching ? results : results.filter((p) => !matches.includes(p));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-4 pt-1 pb-3 md:px-3 md:pt-3">
        <InputGroup>
          <InputGroupAddon>
            <Search className="size-4" aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            autoFocus={autoFocus}
            aria-label="Search by name or amount"
            placeholder="Search by name or amount"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </InputGroup>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-2 pb-3">
        {!searching && item.rules.length > 0 && (
          <Section title="Linked now">
            {item.rules.map((rule) => (
              <LinkedRule key={rule.id} rule={rule} onUnfollow={() => onUnfollow(rule.id)} />
            ))}
          </Section>
        )}
        {payees === null ? (
          <div className="flex flex-col gap-2 px-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12 w-full rounded-lg" />
            ))}
          </div>
        ) : payees.length === 0 ? (
          <p className="px-2 py-3 text-footnote text-muted-foreground">Nothing at the bank to link yet.</p>
        ) : (
          <>
            {matches.length > 0 && (
              <Section title={`Looks like ${item.name}`}>
                {matches.map((p) => (
                  <PayeeRow key={p.key} payee={p} itemId={item.id} selected={p.key === selectedKey} onSelect={() => onSelect(p)} />
                ))}
              </Section>
            )}
            <Section title={searching ? times(results.length, "result") : matches.length ? "Everything else" : "All payments"}>
              {rest.map((p) => (
                <PayeeRow key={p.key} payee={p} itemId={item.id} selected={p.key === selectedKey} onSelect={() => onSelect(p)} />
              ))}
              {searching && results.length === 0 && (
                <li className="px-2 py-3 text-footnote text-muted-foreground">Nothing matches &ldquo;{query.trim()}&rdquo;.</li>
              )}
            </Section>
          </>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="truncate px-2 text-caption font-medium text-muted-foreground">{title}</h3>
      <ul className="flex flex-col">{children}</ul>
    </section>
  );
}

function PayeeRow({ payee, itemId, selected, onSelect }: { payee: BankPayee; itemId: string; selected: boolean; onSelect: () => void }) {
  const scope = accountScope(payee.account, useSeveralAccounts());
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected || undefined}
        className={cn(
          "flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-raised",
          selected && "bg-raised",
        )}
      >
        <PayeeIcon name={payee.name} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-subhead text-foreground">
            {payee.name}
            {scope && <span className="text-muted-foreground"> · {scope}</span>}
          </span>
          <span className="truncate text-footnote tabular-nums text-muted-foreground">{summary(payee, itemId)}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground md:hidden" aria-hidden />
      </button>
    </li>
  );
}

function LinkedRule({ rule, onUnfollow }: { rule: ItemRule; onUnfollow: () => void }) {
  const scope = accountScope(rule.account, useSeveralAccounts());
  const Icon = takesEverything(rule) ? Store : rule.checkEach && !rule.settled ? ListChecks : Repeat;
  return (
    <li className="flex items-center gap-3 px-2 py-2">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-subhead tabular-nums text-foreground">{ruleLabel(rule)}</span>
        <span className="truncate text-footnote text-muted-foreground">{[ruleDetail(rule), scope].filter(Boolean).join(" · ")}</span>
      </span>
      <button
        type="button"
        onClick={onUnfollow}
        aria-label={`Unlink ${ruleLabel(rule)}`}
        title="Unlink. Charges already here stay."
        className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-raised hover:text-destructive"
      >
        <X className="size-4" />
      </button>
    </li>
  );
}
