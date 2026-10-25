"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Search } from "lucide-react";
import { formatPrice, formatWholePrice, shortDate } from "@/lib/domain";
import { formatInterval } from "@/lib/interval";
import type { BankAmount, BankBill, BankPayee } from "@/lib/items-api";
import { type BankPick, accountScope, pickKey } from "@/lib/bank-picks";
import { useSeveralAccounts } from "@/lib/use-several-accounts";
import { cn, normalizeForSearch } from "@/lib/utils";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ItemIcon } from "../item-icon";

const SUGGESTED = 4;
// Rows shown before "Show all": a shop can have hundreds of charges.
const ROWS_SHOWN = 8;
const expand = { type: "spring", bounce: 0, duration: 0.3 } as const;

// The likeliest payees first: the server already ranks bills, then shops by
// spend, then rare buys.
export const suggestedPayees = (payees: BankPayee[]) => payees.slice(0, SUGGESTED);

const every = (days: number) => formatInterval(Math.max(1, Math.round(days))).toLowerCase();
const times = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function payeeDetail(payee: BankPayee): string {
  if (payee.kind === "bills" && payee.bills.length > 1) return times(payee.bills.length, "bill");
  if (payee.kind === "bills") {
    const bill = payee.bills[0];
    return [formatPrice(bill.amount, payee.currency), every(bill.avgIntervalDays), times(bill.chargeCount, "charge")].join(" · ");
  }
  const only = payee.kind === "rare" && payee.amounts.length === 1 && payee.amounts[0].charges.length === 1 ? payee.amounts[0].charges[0] : null;
  if (only) return `${formatPrice(only.amount, payee.currency)} · ${shortDate(only.date)}`;
  const parts = [times(payee.chargeCount, payee.kind === "rare" ? "purchase" : "charge")];
  if (payee.kind === "shop" && payee.monthlySpend > 0) parts.push(`~${formatWholePrice(payee.monthlySpend, payee.currency)}/mo`);
  return parts.join(" · ");
}

// A payee you add as one thing: a single bill, or a single rare purchase.
function singlePick(payee: BankPayee): BankPick | null {
  if (payee.kind === "bills" && payee.bills.length === 1) return { kind: "bill", payee, bill: payee.bills[0] };
  if (payee.kind === "rare" && payee.amounts.length === 1) return { kind: "charges", payee, charges: payee.amounts[0].charges };
  return null;
}

const rowButton =
  "flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left outline-none transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50 active:bg-raised";
const divided =
  "relative not-first:before:absolute not-first:before:top-0 not-first:before:right-0 not-first:before:left-15 not-first:before:h-px not-first:before:bg-border";

function Action({ selected, label }: { selected: boolean; label: string }) {
  return selected ? (
    <span className="flex shrink-0 items-center gap-1 text-footnote font-medium text-accent">
      <Check className="size-3.5" aria-hidden />
      Picked
    </span>
  ) : (
    <span className="shrink-0 text-footnote font-medium text-accent">{label}</span>
  );
}

// A row inside an opened payee: no icon, a lighter line.
function InnerRow({ title, detail, selected, onPick }: { title: string; detail: string; selected: boolean; onPick: () => void }) {
  return (
    <li className={divided}>
      <button type="button" onClick={onPick} aria-current={selected || undefined} className={cn(rowButton, "w-full py-2.5", selected && "bg-raised")}>
        <span className="w-9 shrink-0" aria-hidden />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-footnote tabular-nums text-foreground">{title}</span>
          <span className="truncate text-caption tabular-nums text-muted-foreground">{detail}</span>
        </span>
        <Action selected={selected} label="Add" />
      </button>
    </li>
  );
}

// Bills, then charges grouped by exact amount: repeats on top, then single
// charges, newest first.
function PayeeContents({ payee, selectedKey, onPick }: { payee: BankPayee; selectedKey: string | null; onPick: (pick: BankPick) => void }) {
  const [showAll, setShowAll] = useState(false);
  const money = (n: number) => formatPrice(n, payee.currency);
  const billPick = (bill: BankBill): BankPick => ({ kind: "bill", payee, bill });
  const amountPick = (amount: BankAmount): BankPick => ({ kind: "charges", payee, charges: amount.charges });
  const rows = [
    ...payee.bills.map((bill) => ({
      key: bill.seriesId,
      title: money(bill.amount),
      detail: `${every(bill.avgIntervalDays)} · ${times(bill.chargeCount, "charge")}`,
      pick: billPick(bill),
    })),
    ...payee.amounts.map((amount) => ({
      key: amount.charges[0].transactionId,
      title: money(amount.amount),
      detail: amount.charges.length > 1 ? `${times(amount.charges.length, "time")} · last ${shortDate(amount.charges[0].date)}` : shortDate(amount.charges[0].date),
      pick: amountPick(amount),
    })),
  ];
  const shown = showAll ? rows : rows.slice(0, ROWS_SHOWN);

  return (
    <ul className="border-t border-border">
      {shown.map((row) => (
        <InnerRow key={row.key} title={row.title} detail={row.detail} selected={selectedKey === pickKey(row.pick)} onPick={() => onPick(row.pick)} />
      ))}
      {!showAll && rows.length > ROWS_SHOWN && (
        <li>
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="w-full px-3 py-2.5 pl-15 text-left text-footnote text-accent outline-none hover:underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
          >
            Show all {rows.length}
          </button>
        </li>
      )}
    </ul>
  );
}

// One payee. A single bill or purchase is one row; anything with more in it
// opens to show its charges. A shop's row follows everything from it when it
// can.
function PayeeRow({ payee, selectedKey, onPick }: { payee: BankPayee; selectedKey: string | null; onPick: (pick: BankPick) => void }) {
  const scope = accountScope(payee.account, useSeveralAccounts());
  const single = singlePick(payee);
  const whole: BankPick | null = payee.kind === "shop" && payee.merchantId ? { kind: "shop", payee } : null;
  // Opens on its own when what's picked is inside it.
  const [open, setOpen] = useState(() => !single && selectedKey !== null && containsPick(payee, selectedKey));
  const headPick = single ?? whole;
  const selected = headPick !== null && selectedKey === pickKey(headPick);
  const icon = <ItemIcon item={{ name: payee.name, type: payee.suggestedType }} size="md" />;
  const text = (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="truncate text-subhead text-foreground">
        {payee.name}
        {scope && <span className="text-muted-foreground"> · {scope}</span>}
      </span>
      <span className="truncate text-footnote tabular-nums text-muted-foreground">{payeeDetail(payee)}</span>
    </span>
  );

  if (single) {
    return (
      <li className={divided}>
        <button type="button" onClick={() => onPick(single)} aria-current={selected || undefined} className={cn(rowButton, "w-full", selected && "bg-raised")}>
          {icon}
          {text}
          <Action selected={selected} label="Add" />
        </button>
      </li>
    );
  }

  return (
    <li className={divided}>
      <div className={cn("flex items-stretch", selected && "bg-raised")}>
        <button
          type="button"
          aria-current={selected || undefined}
          aria-expanded={whole ? undefined : open}
          onClick={() => (whole ? onPick(whole) : setOpen((o) => !o))}
          className={rowButton}
        >
          {icon}
          {text}
          {whole && <Action selected={selected} label="Track all" />}
        </button>
        <button
          type="button"
          aria-label={open ? `Hide ${payee.name}` : `Show what's in ${payee.name}`}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="flex w-11 shrink-0 items-center justify-center text-muted-foreground outline-none transition-colors hover:bg-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
        >
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} transition={expand} className="overflow-hidden">
            <PayeeContents payee={payee} selectedKey={selectedKey} onPick={onPick} />
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function containsPick(payee: BankPayee, key: string): boolean {
  return payee.bills.some((b) => key === `bill:${b.seriesId}`) || payee.amounts.some((a) => a.charges.some((c) => key.includes(c.transactionId)));
}

export function PayeeList({ payees, selectedKey, onPick }: { payees: BankPayee[]; selectedKey: string | null; onPick: (pick: BankPick) => void }) {
  return (
    <ul className="flex flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      {payees.map((payee) => (
        <PayeeRow key={payee.key} payee={payee} selectedKey={selectedKey} onPick={onPick} />
      ))}
    </ul>
  );
}

// Everything the bank found, searchable. The list grows with its results
// instead of scrolling inside a fixed box; the sheet itself scrolls.
export function PayeeSearch({ payees, selectedKey, onPick }: { payees: BankPayee[]; selectedKey: string | null; onPick: (pick: BankPick) => void }) {
  const [query, setQuery] = useState("");
  const needle = normalizeForSearch(query.trim());
  const results = payees.filter(
    (p) =>
      normalizeForSearch(p.name).includes(needle) ||
      normalizeForSearch(p.account?.bank ?? "").includes(needle) ||
      p.bills.some((b) => normalizeForSearch(b.name).includes(needle)),
  );

  return (
    <div className="flex flex-col gap-2">
      <InputGroup>
        <InputGroupAddon>
          <Search className="size-4" aria-hidden />
        </InputGroupAddon>
        <InputGroupInput autoFocus aria-label="Search payments" placeholder="Search payments" value={query} onChange={(e) => setQuery(e.target.value)} />
      </InputGroup>
      {results.length ? (
        <PayeeList payees={results} selectedKey={selectedKey} onPick={onPick} />
      ) : (
        <p className="py-3 text-footnote text-muted-foreground">No payment matches &ldquo;{query.trim()}&rdquo;.</p>
      )}
    </div>
  );
}
