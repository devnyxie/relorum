"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Search } from "lucide-react";
import { formatPrice, formatWholePrice, shortDate } from "@/lib/domain";
import { every, times, tooClose } from "@/lib/payee-text";
import type { BankAmount, BankBill, BankPayee, ItemRef } from "@/lib/items-api";
import { type BankPick, accountScope, canTakeAll, pickKey, seriesKey } from "@/lib/bank-picks";
import { searchPayees } from "@/lib/payee-match";
import { useSeveralAccounts } from "@/lib/use-several-accounts";
import { cn } from "@/lib/utils";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { PayeeIcon } from "../payee-icon";

const SUGGESTED = 4;
// Rows shown before "Show all": a shop can have hundreds of charges.
const ROWS_SHOWN = 8;
const expand = { type: "spring", bounce: 0, duration: 0.3 } as const;

const wholeShop = (payee: BankPayee) => payee.kind === "shop" && !!payee.merchantId && canTakeAll(payee);

// Something in it can still be added.
const hasOffer = (payee: BankPayee) =>
  wholeShop(payee) || payee.bills.some((b) => !b.item && !b.blockedBy) || payee.amounts.some((a) => !a.item);

// The server lists the latest paid first.
export const suggestedPayees = (payees: BankPayee[]) => payees.filter(hasOffer).slice(0, SUGGESTED);

// The item holding everything left in a payee, when one does.
function heldBy(payee: BankPayee, itemId: string | undefined): string | null {
  const holders = [...payee.bills.map((b) => b.item ?? b.chargesOn), ...payee.amounts.map((a) => a.item)];
  if (holders.length === 0 || holders.some((h) => !h)) return null;
  const names = new Set(holders.map((h) => h!.name));
  if (holders.every((h) => h!.id === itemId)) return "all added";
  return names.size === 1 ? `on ${[...names][0]}` : "all on items";
}

// What picking a row does: add it, nothing (already on this item), move
// charges another item holds, or follow a bill whose charges are already
// here. A bill another item follows can't move.
type RowAction = "Add" | "Added" | "Move" | "Follow" | "Track all" | null;

// Who holds a row, named only when it isn't the item being added to.
const elsewhere = (holder: ItemRef | null, itemId: string | undefined) => (holder && holder.id !== itemId ? `on ${holder.name}` : null);

function billAction(bill: BankBill, itemId: string | undefined): RowAction {
  if (bill.item) return rowAction(bill.item, itemId, false);
  if (bill.blockedBy) return null;
  return bill.chargesOn && bill.chargesOn.id === itemId ? "Follow" : "Add";
}

function rowAction(holder: ItemRef | null, itemId: string | undefined, movable: boolean): RowAction {
  if (!holder) return "Add";
  if (holder.id === itemId) return "Added";
  return movable ? "Move" : null;
}

function payeeDetail(payee: BankPayee, itemId: string | undefined): string {
  if (payee.kind === "bills" && payee.bills.length > 1) return times(payee.bills.length, "bill");
  if (payee.kind === "bills") {
    const bill = payee.bills[0];
    return [formatPrice(bill.amount, payee.currency), every(bill.avgIntervalDays), times(bill.chargeCount, "charge")].join(" · ");
  }
  const only =
    payee.kind === "rare" && payee.bills.length === 0 && payee.amounts.length === 1 && payee.amounts[0].charges.length === 1 ? payee.amounts[0].charges[0] : null;
  if (only) return `${formatPrice(only.amount, payee.currency)} · ${shortDate(only.date)}`;
  const parts = [times(payee.chargeCount, payee.kind === "rare" ? "purchase" : "charge")];
  const held = heldBy(payee, itemId);
  if (held) parts.push(held);
  else if (payee.kind === "shop" && payee.monthlySpend > 0) parts.push(`~${formatWholePrice(payee.monthlySpend, payee.currency)}/mo`);
  return parts.join(" · ");
}

// A payee you add as one thing: a single bill, or a single rare purchase.
function singlePick(payee: BankPayee): BankPick | null {
  if (payee.kind === "bills" && payee.bills.length === 1 && !payee.bills[0].item && !payee.bills[0].blockedBy) return { kind: "bill", payee, bill: payee.bills[0] };
  // Bills here are followed ones, kept on show.
  if (payee.kind === "rare" && payee.bills.length === 0 && payee.amounts.length === 1 && !payee.amounts[0].item)
    return { kind: "charges", payee, charges: payee.amounts[0].charges };
  return null;
}

export const rowButton =
  "flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left outline-none transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50 active:bg-raised";
export const divided =
  "relative not-first:before:absolute not-first:before:top-0 not-first:before:right-0 not-first:before:left-15 not-first:before:h-px not-first:before:bg-border";

export function Action({ selected, label }: { selected: boolean; label: RowAction }) {
  if (!label && !selected) return null;
  return selected || label === "Added" ? (
    <span className="flex shrink-0 items-center gap-1 text-footnote font-medium text-accent">
      <Check className="size-3.5" aria-hidden />
      {selected ? "Picked" : label}
    </span>
  ) : (
    <span className="shrink-0 text-footnote font-medium text-accent">{label}</span>
  );
}

// A row inside an opened payee: no icon, a lighter line. Charges already on
// the item being added to can't be picked again.
function InnerRow({
  title,
  detail,
  label,
  selected,
  onPick,
}: {
  title: string;
  detail: string;
  label: RowAction;
  selected: boolean;
  onPick: () => void;
}) {
  const inert = label === "Added" || label === null;
  return (
    <li className={divided}>
      <button
        type="button"
        onClick={onPick}
        disabled={inert}
        aria-current={selected || undefined}
        className={cn(rowButton, "w-full py-2.5 disabled:pointer-events-none", selected && "bg-raised")}
      >
        <span className="w-9 shrink-0" aria-hidden />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-footnote tabular-nums text-foreground">{title}</span>
          <span className="truncate text-caption tabular-nums text-muted-foreground">{detail}</span>
        </span>
        <Action selected={selected} label={label} />
      </button>
    </li>
  );
}

// Bills, then charges grouped by exact amount: repeats on top, then single
// charges, newest first.
function PayeeContents({ payee, itemId, selectedKey, onPick }: PayeeProps) {
  const [showAll, setShowAll] = useState(false);
  const money = (n: number) => formatPrice(n, payee.currency);
  const billPick = (bill: BankBill): BankPick => ({ kind: "bill", payee, bill });
  const amountPick = (amount: BankAmount): BankPick => ({ kind: "charges", payee, charges: amount.charges });
  const rows = [
    ...payee.bills.map((bill) => ({
      key: bill.seriesId,
      title: money(bill.amount),
      detail: [every(bill.avgIntervalDays), times(bill.chargeCount, "charge"), bill.blockedBy ? tooClose(bill.blockedBy) : elsewhere(bill.item ?? bill.chargesOn, itemId)]
        .filter(Boolean)
        .join(" · "),
      label: billAction(bill, itemId),
      pick: billPick(bill),
    })),
    ...payee.amounts.map((amount) => {
      const when = amount.charges.length > 1 ? `${times(amount.charges.length, "time")} · last ${shortDate(amount.charges[0].date)}` : shortDate(amount.charges[0].date);
      return {
        key: amount.charges[0].transactionId,
        title: money(amount.amount),
        detail: [when, elsewhere(amount.item, itemId)].filter(Boolean).join(" · "),
        // Picking charges another item holds moves them here.
        label: rowAction(amount.item, itemId, true),
        pick: amountPick(amount),
      };
    }),
  ];
  const shown = showAll ? rows : rows.slice(0, ROWS_SHOWN);

  return (
    <ul className="border-t border-border">
      {shown.map((row) => (
        <InnerRow
          key={row.key}
          title={row.title}
          detail={row.detail}
          label={row.label}
          selected={selectedKey === pickKey(row.pick)}
          onPick={() => onPick(row.pick)}
        />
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
type PayeeProps = {
  payee: BankPayee;
  // The item being added to, when there is one.
  itemId?: string;
  selectedKey: string | null;
  onPick: (pick: BankPick) => void;
};

function PayeeRow({ payee, itemId, selectedKey, onPick }: PayeeProps) {
  const scope = accountScope(payee.account, useSeveralAccounts());
  const single = singlePick(payee);
  const whole: BankPick | null = wholeShop(payee) ? { kind: "shop", payee } : null;
  // Opens on its own when what's picked is inside it.
  const [open, setOpen] = useState(() => !single && selectedKey !== null && containsPick(payee, selectedKey));
  const headPick = single ?? whole;
  // The every-account row of a shared shop holds only the shop itself.
  const hasContents = payee.bills.length + payee.amounts.length > 0;
  const selected = headPick !== null && selectedKey === pickKey(headPick);
  const icon = <PayeeIcon name={payee.name} />;
  const text = (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="truncate text-subhead text-foreground">
        {payee.name}
        {scope && <span className="text-muted-foreground"> · {scope}</span>}
      </span>
      <span className="truncate text-footnote tabular-nums text-muted-foreground">{payeeDetail(payee, itemId)}</span>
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
        {hasContents && (
        <button
          type="button"
          aria-label={open ? `Hide ${payee.name}` : `Show what's in ${payee.name}`}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="flex w-11 shrink-0 items-center justify-center text-muted-foreground outline-none transition-colors hover:bg-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
        >
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
        )}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} transition={expand} className="overflow-hidden">
            <PayeeContents payee={payee} itemId={itemId} selectedKey={selectedKey} onPick={onPick} />
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function containsPick(payee: BankPayee, key: string): boolean {
  return payee.bills.some((b) => key === seriesKey(b.seriesId)) || payee.amounts.some((a) => a.charges.some((c) => key.includes(c.transactionId)));
}

type ListProps = Omit<PayeeProps, "payee"> & { payees: BankPayee[] };

const bar = "animate-pulse rounded-full bg-foreground/[0.06]";

// The first load only - later opens have the list in hand. Laid out like
// the list it stands in for (heading, SUGGESTED rows, the search link), so
// the swap changes what's shown, not where anything is.
export function PayeesPlaceholder() {
  return (
    <div className="flex flex-col gap-2" aria-busy aria-label="Loading payments">
      <span className="flex h-4 items-center">
        <span className={cn(bar, "h-2 w-28")} />
      </span>
      <ul className="flex flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        {Array.from({ length: SUGGESTED }, (_, i) => (
          <li key={i} className={cn(divided, "flex items-center gap-3 px-3 py-3")}>
            <span className="size-9 shrink-0 animate-pulse rounded-lg bg-foreground/[0.06]" />
            <span className="flex flex-1 flex-col">
              <span className="flex h-[22.5px] items-center">
                <span className={cn(bar, "h-2.5")} style={{ width: `${[46, 38, 52, 34][i]}%` }} />
              </span>
              <span className="flex h-[19.5px] items-center">
                <span className={cn(bar, "h-2")} style={{ width: `${[28, 34, 24, 30][i]}%` }} />
              </span>
            </span>
          </li>
        ))}
      </ul>
      <span className="flex h-[27.5px] items-center px-1">
        <span className={cn(bar, "h-2 w-36")} />
      </span>
    </div>
  );
}

export function PayeeList({ payees, itemId, selectedKey, onPick }: ListProps) {
  return (
    <ul className="flex flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      {payees.map((payee) => (
        <PayeeRow key={payee.key} payee={payee} itemId={itemId} selectedKey={selectedKey} onPick={onPick} />
      ))}
    </ul>
  );
}

// Everything the bank found, searchable. The list grows with its results
// instead of scrolling inside a fixed box; the sheet itself scrolls.
export function PayeeSearch({ payees, itemId, selectedKey, onPick }: ListProps) {
  const [query, setQuery] = useState("");
  // A shared shop with nothing to take whole has nothing to show either.
  const results = searchPayees(payees.filter((p) => p.bills.length + p.amounts.length > 0 || canTakeAll(p)), query);

  return (
    <div className="flex flex-col gap-2">
      <InputGroup>
        <InputGroupAddon>
          <Search className="size-4" aria-hidden />
        </InputGroupAddon>
        <InputGroupInput autoFocus aria-label="Search by name or amount" placeholder="Search by name or amount" value={query} onChange={(e) => setQuery(e.target.value)} />
      </InputGroup>
      {results.length ? (
        <PayeeList payees={results} itemId={itemId} selectedKey={selectedKey} onPick={onPick} />
      ) : (
        <p className="py-3 text-footnote text-muted-foreground">No payment matches &ldquo;{query.trim()}&rdquo;.</p>
      )}
    </div>
  );
}
