"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { formatPrice, shortDate } from "@/lib/domain";
import type { BankPayee } from "@/lib/items-api";
import { type BankPick, accountScope, pickKey } from "@/lib/bank-picks";
import { type PayeePayment, latestPayments, searchPayments } from "@/lib/payee-match";
import { times } from "@/lib/payee-text";
import { useSeveralAccounts } from "@/lib/use-several-accounts";
import { cn } from "@/lib/utils";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { PayeeIcon } from "../payee-icon";
import { Action, divided, rowButton } from "./bank-payees";

const PAGE = 12;

type Props = { payees: BankPayee[]; selectedKey: string | null; onPick: (pick: BankPick) => void };

// What a subscription or bill starts from: single payments, the latest
// first, each payee and price once.
export function PaymentPicker({ payees, selectedKey, onPick }: Props) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const payments = useMemo(() => latestPayments(payees), [payees]);
  const results = searchPayments(payments, query);

  return (
    <div className="flex flex-col gap-2">
      <InputGroup>
        <InputGroupAddon>
          <Search className="size-4" aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          autoFocus
          aria-label="Search by name or amount"
          placeholder="Search by name or amount"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setShown(PAGE);
          }}
        />
      </InputGroup>
      {results.length > 0 ? (
        <ul className="flex flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          {results.slice(0, shown).map((found) => (
            <PaymentRow key={found.payment.seriesId} found={found} selectedKey={selectedKey} onPick={onPick} />
          ))}
        </ul>
      ) : (
        <p className="py-3 text-footnote text-muted-foreground">
          {query.trim() ? <>No payment matches &ldquo;{query.trim()}&rdquo;.</> : "Every payment here is already followed."}
        </p>
      )}
      {results.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="self-start rounded-md px-1 py-1 text-footnote text-accent outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          Show older
        </button>
      )}
    </div>
  );
}

function PaymentRow({ found: { payee, payment }, selectedKey, onPick }: { found: PayeePayment } & Omit<Props, "payees">) {
  const scope = accountScope(payee.account, useSeveralAccounts());
  const pick: BankPick = { kind: "payment", payee, payment };
  const selected = selectedKey === pickKey(pick);
  const name = payment.name || payee.name;
  const detail = [shortDate(payment.lastSeen), payment.chargeCount > 1 && times(payment.chargeCount, "charge"), name !== payee.name && payee.name, scope];
  return (
    <li className={divided}>
      <button
        type="button"
        onClick={() => onPick(pick)}
        aria-current={selected || undefined}
        className={cn(rowButton, "w-full", selected && "bg-raised")}
      >
        <PayeeIcon name={name} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-subhead text-foreground">{name}</span>
          <span className="truncate text-footnote tabular-nums text-muted-foreground">{detail.filter(Boolean).join(" · ")}</span>
        </span>
        <span className="shrink-0 text-subhead tabular-nums text-foreground">{formatPrice(payment.amount, payee.currency)}</span>
        {selected && <Action selected label={null} />}
      </button>
    </li>
  );
}
