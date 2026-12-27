"use client";

import { useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { useAppState } from "@/lib/app-state";
import { formatPrice, withYear } from "@/lib/domain";
import { displayName } from "@/lib/transaction-display";
import { useTransactionSearch } from "@/lib/use-transaction-search";
import { wishCost, type Wish } from "@/lib/wishes-api";
import { ApproxPrimary } from "../approx-primary";
import { DetailHero, DetailSection } from "../detail-layout";
import { SettingsRow, SettingsSection } from "../settings/settings-list";

function useHasTransactions() {
  const { bankConnections, accounts } = useAppState();
  return bankConnections.length > 0 || accounts.some((a) => a.kind === "manual");
}

// Finds the payment a wish was bought with. onPick resolves once it's saved.
function PaymentPicker({ onPick, onCancel, children }: {
  onPick: (transactionId: string) => Promise<void>;
  onCancel: () => void;
  children?: React.ReactNode;
}) {
  const hasTransactions = useHasTransactions();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const results = useTransactionSearch(query, hasTransactions, 12);
  const payments = results?.filter((tx) => tx.credit_debit === "DBIT").slice(0, 6);

  async function pick(transactionId: string) {
    setBusy(true);
    await onPick(transactionId);
    setBusy(false);
  }

  return (
    <DetailSection
      title="Which payment was it?"
      trailing={
        <button type="button" onClick={onCancel} className="text-accent">
          Cancel
        </button>
      }
    >
      {hasTransactions && (
        <>
          <InputGroup className="h-11 rounded-xl">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search payments" aria-label="Search payments" autoFocus />
          </InputGroup>
          <ul className="flex flex-col">
            {payments === undefined ? (
              <li className="flex items-center gap-2 py-3 text-footnote text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" /> Looking…
              </li>
            ) : payments.length === 0 ? (
              <li className="py-3 text-footnote text-muted-foreground">No payments match.</li>
            ) : (
              payments.map((tx) => (
                <li key={tx.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => pick(tx.id)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left text-footnote transition-colors hover:bg-raised active:bg-raised"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-foreground">{displayName(tx) || "—"}</span>
                      <span className="text-caption text-muted-foreground">{tx.booking_date && withYear(tx.booking_date)}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-foreground">{formatPrice(parseFloat(tx.amount), tx.currency)}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </>
      )}
      {children}
    </DetailSection>
  );
}

// Buying an open wish. The payment is optional: a cash buy, or one not
// synced yet, which can be linked later.
export function BuyPicker({ wish, onCancel }: { wish: Wish; onCancel: () => void }) {
  const { buyWish } = useAppState();
  const hasTransactions = useHasTransactions();
  const [busy, setBusy] = useState(false);

  async function buy(transactionId?: string) {
    setBusy(true);
    const updated = await buyWish(wish.id, transactionId);
    setBusy(false);
    if (updated) onCancel();
  }

  return (
    <PaymentPicker onPick={buy} onCancel={onCancel}>
      {parseFloat(wish.progress) > 0 && (
        <p className="text-caption text-muted-foreground">What you set aside for it stops being held back once it&apos;s bought.</p>
      )}
      <Button variant="outline" size="action" disabled={busy} onClick={() => buy()}>
        {busy && <Loader2 className="size-4 animate-spin" />}
        {hasTransactions ? "It's not here, just mark it bought" : "Mark it bought"}
      </Button>
    </PaymentPicker>
  );
}

// What the linked payment came to.
export function PaidHero({ wish }: { wish: Wish }) {
  const cost = wishCost(wish);
  if (!cost) return null;
  return (
    <DetailHero
      value={<span className="tabular-nums">{formatPrice(cost.amount, cost.currency)}</span>}
      unit={
        <>
          paid <ApproxPrimary amount={cost.amount} currency={cost.currency} rate={cost.primaryRate} />
        </>
      }
    />
  );
}

// The payment it was bought with, or just the day; the link can be added,
// changed or removed at any time.
export function BoughtSection({ wish }: { wish: Wish }) {
  const { setWishPurchase } = useAppState();
  const hasTransactions = useHasTransactions();
  const [picking, setPicking] = useState(false);
  const { purchase, decidedOn } = wish.outcome!;

  if (picking) {
    return (
      <PaymentPicker
        onPick={async (transactionId) => {
          if (await setWishPurchase(wish.id, transactionId)) setPicking(false);
        }}
        onCancel={() => setPicking(false)}
      />
    );
  }

  return (
    <SettingsSection
      title="Bought"
      action={
        <>
          {purchase && (
            <Button variant="ghost" size="sm" onClick={() => setWishPurchase(wish.id, null)}>
              Unlink
            </Button>
          )}
          {hasTransactions && (
            <Button variant="ghost" size="sm" onClick={() => setPicking(true)}>
              {purchase ? "Change" : "Link a payment"}
            </Button>
          )}
        </>
      }
    >
      <SettingsRow label={purchase ? purchase.name : "On"} description={purchase ? withYear(purchase.date) : undefined}>
        <span className="text-footnote tabular-nums text-foreground">
          {purchase ? formatPrice(parseFloat(purchase.amount), purchase.currency) : withYear(decidedOn)}
        </span>
      </SettingsRow>
    </SettingsSection>
  );
}
