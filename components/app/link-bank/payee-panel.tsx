"use client";

import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { formatPrice, formatWholePrice, shortDate, type Item } from "@/lib/domain";
import type { BankBill, BankPayee } from "@/lib/items-api";
import { accountScope, canTakeAll, followerOf, followerOfCharges } from "@/lib/bank-picks";
import { looseCharges, type PayeeCharge } from "@/lib/payee-match";
import { every, times, tooClose } from "@/lib/payee-text";
import { useSeveralAccounts } from "@/lib/use-several-accounts";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { PriceHistory } from "../add-item/price-history";
import { PayeeIcon } from "../payee-icon";

// What to link from a payee: everything from it from now on, one of its
// repeating payments (at its amount, or confirming each when it has none),
// or past charges picked one by one.
export type LinkChoice =
  | { kind: "shop" }
  | { kind: "bill"; bill: BankBill }
  | { kind: "amount"; min: number; max: number }
  | { kind: "charges"; transactionIds: string[] };

type Option = { kind: "shop" } | { kind: "bill"; bill: BankBill } | { kind: "amount" } | { kind: "pick" };

const parseAmount = (raw: string) => {
  const n = Number(raw.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
};

// The amount the payee charges most often, to start a set amount from.
function commonAmount(payee: BankPayee): number | null {
  const top = [...payee.amounts].sort((a, b) => b.charges.length - a.charges.length)[0];
  return top?.amount ?? payee.bills[0]?.amount ?? null;
}

const CHARGES_SHOWN = 12;

function firstOption(payee: BankPayee, itemId: string): Option | null {
  const bill = payee.bills.find((b) => !b.item && !b.blockedBy);
  if (bill) return { kind: "bill", bill };
  if (looseCharges(payee).some((c) => c.item?.id !== itemId)) return { kind: "pick" };
  return null;
}

export function PayeePanel({
  item,
  payee,
  onBack,
  onLink,
  linking,
}: {
  item: Item;
  payee: BankPayee;
  // Back to the list, on a phone.
  onBack?: () => void;
  onLink: (choice: LinkChoice) => void;
  // Waiting for the server's word.
  linking: boolean;
}) {
  const scope = accountScope(payee.account, useSeveralAccounts());
  const [option, setOption] = useState<Option | null>(() => firstOption(payee, item.id));
  const charges = looseCharges(payee);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const money = (n: number) => formatPrice(n, payee.currency);
  const steady = (bill: BankBill) => !bill.checksEach;
  const linkable = Boolean(payee.merchantId || payee.seriesId);
  const takeAll = canTakeAll(payee);
  const [amountMode, setAmountMode] = useState<"exact" | "range">("exact");
  const [from, setFrom] = useState(() => commonAmount(payee)?.toFixed(2) ?? "");
  const [to, setTo] = useState("");
  const lo = parseAmount(from);
  const hi = amountMode === "exact" ? lo : parseAmount(to);
  const amountsValid = lo != null && hi != null && lo <= hi;
  const amountsTaken = amountsValid ? followerOf(payee, lo, hi) : null;
  const allAmounts = [...payee.amounts.flatMap((a) => a.charges.map(() => a.amount)), ...payee.bills.flatMap((b) => b.charges.map((c) => c.amount))];
  const matching = amountsValid ? allAmounts.filter((a) => a >= lo! - 0.001 && a <= hi! + 0.001).length : 0;
  // Picking a bill's charges follows its payee (items/rules.go followPicked).
  const picksFollow = (item.type === "subscription" || item.type === "obligation") && item.rules.length === 0;

  const action = (() => {
    if (!option) return null;
    if (option.kind === "shop") return { label: "Link every charge", choice: { kind: "shop" } as LinkChoice };
    if (option.kind === "bill") return { label: "Follow this payment", choice: { kind: "bill", bill: option.bill } as LinkChoice };
    if (option.kind === "amount")
      return amountsValid && !amountsTaken ? { label: "Link these payments", choice: { kind: "amount", min: lo!, max: hi! } as LinkChoice } : null;
    if (picked.size === 0) return null;
    return { label: `Link ${times(picked.size, "charge")}`, choice: { kind: "charges", transactionIds: [...picked] } as LinkChoice };
  })();

  const effect = (() => {
    if (!option) return "Pick how to link it.";
    if (option.kind === "shop") return `All ${payee.chargeCount} so far, and new ones as they come.`;
    if (option.kind === "bill")
      return steady(option.bill)
        ? `${times(option.bill.chargeCount, "charge")} so far, and new ones as they come.`
        : `${times(option.bill.chargeCount, "charge")} so far. You'll confirm the next few, then they link on their own.`;
    if (option.kind === "amount" && amountsTaken) return `${amountsTaken.name} already follows ${amountMode === "exact" ? "this amount" : "some of these amounts"}.`;
    if (option.kind === "amount")
      return amountsValid
        ? `${times(matching, "payment")} so far, and new ones at ${amountMode === "exact" ? "this amount" : "these amounts"}.`
        : amountMode === "range" ? "Enter two amounts, the smaller first." : "Enter an amount.";
    const moving = charges.filter((c) => picked.has(c.transactionId) && c.item && c.item.id !== item.id).length;
    const pickedAmounts = charges.filter((c) => picked.has(c.transactionId)).map((c) => c.amount);
    const next = picksFollow && picked.size >= 2 && !followerOfCharges(payee, pickedAmounts) ? `New ones from ${payee.name} will link too.` : "New ones won't link on their own.";
    if (picked.size === 0) return "Tick the charges to link.";
    return moving ? `${times(moving, "charge")} will move here from other items. ${next}` : next;
  })();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 md:px-6">
        {onBack && (
          <button type="button" onClick={onBack} className="-mt-1 flex items-center gap-1 self-start text-footnote font-medium text-accent">
            <ChevronLeft className="size-4" aria-hidden />
            All payments
          </button>
        )}
        <div className="flex items-center gap-3">
          <PayeeIcon name={payee.name} size="lg" />
          <div className="flex min-w-0 flex-col">
            <h3 className="truncate text-headline text-foreground">{payee.name}</h3>
            <p className="truncate text-footnote text-muted-foreground">
              {[times(payee.chargeCount, "charge"), payee.monthlySpend > 0 && `about ${formatWholePrice(payee.monthlySpend, payee.currency)} a month`, scope]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>

        {payee.charges.length > 1 && (
          <PriceHistory history={{ charges: payee.charges, currency: payee.currency, avgIntervalDays: null }} kind={item.type} />
        )}

        <div role="radiogroup" aria-labelledby={`link-${payee.key}`} className="flex flex-col gap-2">
          <h4 id={`link-${payee.key}`} className="mb-1 text-footnote font-medium text-muted-foreground">
            What should link to {item.name}?
          </h4>
          {payee.bills.map((bill) => {
            const elsewhere = bill.item && bill.item.id !== item.id;
            const here = bill.item?.id === item.id;
            return (
              <OptionCard
                key={bill.seriesId}
                selected={option?.kind === "bill" && option.bill.seriesId === bill.seriesId}
                disabled={!!bill.item || !!bill.blockedBy}
                onSelect={() => setOption({ kind: "bill", bill })}
                title={steady(bill) ? `${money(bill.amount)} ${every(bill.avgIntervalDays)}` : `Varying amounts, ${every(bill.avgIntervalDays)}`}
                detail={
                  here
                    ? "Already followed here."
                    : elsewhere
                      ? `Followed by ${bill.item!.name}.`
                      : bill.blockedBy
                        ? `Can't be followed: ${tooClose(bill.blockedBy)}.`
                      : bill.chargesOn?.id === item.id
                        ? `Its ${bill.chargeCount} charges are here already. Follow it so new ones link too.`
                        : steady(bill)
                          ? `${payee.name} at this amount: ${times(bill.chargeCount, "charge")} so far, and new ones as they come. A new price asks first.`
                          : `${payee.name} doesn't say what each payment is for, so you confirm new ones. After three yeses they link on their own.`
                }
                tag={here ? "Linked" : undefined}
              />
            );
          })}
          {linkable && (
            <OptionCard
              selected={option?.kind === "shop"}
              disabled={!takeAll}
              onSelect={() => setOption({ kind: "shop" })}
              title={`Every charge from ${payee.name}`}
              detail={takeAll ? "Whatever you pay there, from now on. Best for an item that is the whole shop." : `${payee.followed[0].item.name} already follows part of it.`}
            />
          )}
          {linkable && (
            <OptionCard
              selected={option?.kind === "amount"}
              onSelect={() => setOption({ kind: "amount" })}
              title="Payments of a set amount"
              detail={`Only what you enter, like every ${payee.name} payment of exactly ${money(commonAmount(payee) ?? 30)}.`}
            >
              {option?.kind === "amount" && (
                <div className="flex flex-col gap-3 px-4 pb-4 pl-11">
                  <SegmentedControl
                    value={amountMode}
                    onChange={setAmountMode}
                    ariaLabel="Amount"
                    options={[
                      { value: "exact", label: "Exactly" },
                      { value: "range", label: "Between" },
                    ]}
                  />
                  <div className="flex items-center gap-2">
                    <Input inputMode="decimal" aria-label={amountMode === "exact" ? "Amount" : "From"} value={from} onChange={(e) => setFrom(e.target.value)} className="tabular-nums" />
                    {amountMode === "range" && (
                      <>
                        <span className="text-footnote text-muted-foreground">and</span>
                        <Input inputMode="decimal" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} className="tabular-nums" />
                      </>
                    )}
                    <span className="text-footnote text-muted-foreground">{payee.currency}</span>
                  </div>
                </div>
              )}
            </OptionCard>
          )}
          {charges.length > 0 && (
            <OptionCard
              selected={option?.kind === "pick"}
              onSelect={() => setOption({ kind: "pick" })}
              title="Only charges I pick"
              detail="Past charges, one by one."
            >
              {option?.kind === "pick" && (
                <ChargeChecklist
                  charges={charges}
                  itemId={item.id}
                  money={money}
                  picked={picked}
                  onToggle={(id, on) =>
                    setPicked((prev) => {
                      const next = new Set(prev);
                      if (on) next.add(id);
                      else next.delete(id);
                      return next;
                    })
                  }
                />
              )}
            </OptionCard>
          )}
        </div>
      </div>

      <div className="flex items-center gap-4 border-t border-border px-5 py-4 md:px-6">
        <p className="min-w-0 flex-1 text-footnote text-muted-foreground">{effect}</p>
        <Button size="lg" disabled={!action || linking} onClick={() => action && onLink(action.choice)}>
          {action?.label ?? "Link"}
        </Button>
      </div>
    </div>
  );
}

function OptionCard({
  selected,
  disabled,
  onSelect,
  title,
  detail,
  tag,
  children,
}: {
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
  title: string;
  detail: string;
  tag?: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl ring-1 transition-colors",
        selected ? "bg-accent/[0.06] ring-accent/60" : "ring-foreground/10",
        disabled && "opacity-60",
      )}
    >
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        disabled={disabled}
        onClick={onSelect}
        className="flex w-full items-start gap-3 rounded-xl px-4 py-3 text-left disabled:cursor-default"
      >
        <span
          aria-hidden
          className={cn(
            "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
            selected ? "border-accent" : "border-border",
          )}
        >
          {selected && <span className="size-2 rounded-full bg-accent" />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2 text-subhead text-foreground">
            <span className="truncate tabular-nums">{title}</span>
            {tag && <span className="shrink-0 rounded-full bg-foreground/[0.08] px-2 py-0.5 text-caption2 text-muted-foreground">{tag}</span>}
          </span>
          <span className="text-footnote text-muted-foreground">{detail}</span>
        </span>
      </button>
      {children}
    </div>
  );
}

function ChargeChecklist({
  charges,
  itemId,
  money,
  picked,
  onToggle,
}: {
  charges: PayeeCharge[];
  itemId: string;
  money: (n: number) => string;
  picked: Set<string>;
  onToggle: (id: string, on: boolean) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? charges : charges.slice(0, CHARGES_SHOWN);
  return (
    <ul className="mx-4 mb-3 flex flex-col border-t border-border pt-1">
      {shown.map((c) => {
        const here = c.item?.id === itemId;
        return (
          <li key={c.transactionId}>
            <label className={cn("flex items-center gap-3 rounded-lg px-1 py-2", here ? "cursor-default" : "cursor-pointer hover:bg-raised")}>
              <Checkbox
                checked={here || picked.has(c.transactionId)}
                disabled={here}
                onCheckedChange={(on) => onToggle(c.transactionId, on === true)}
              />
              <span className="flex-1 text-footnote tabular-nums text-foreground">{shortDate(c.date)}</span>
              {c.item && <span className="truncate text-caption text-muted-foreground">{here ? "Linked" : `on ${c.item.name}`}</span>}
              <span className="w-20 shrink-0 text-right text-footnote tabular-nums text-foreground">{money(c.amount)}</span>
            </label>
          </li>
        );
      })}
      {!all && charges.length > CHARGES_SHOWN && (
        <li>
          <button type="button" onClick={() => setAll(true)} className="px-1 py-2 text-footnote font-medium text-accent hover:underline">
            Show all {charges.length}
          </button>
        </li>
      )}
    </ul>
  );
}
