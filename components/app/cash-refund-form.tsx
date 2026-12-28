"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { getAccountBalances, type Account, type BalanceEntry } from "@/lib/accounts-api";
import { useAppState } from "@/lib/app-state";
import { cashAfterRefund } from "@/lib/cash-refund";
import { formatPrice, withYear } from "@/lib/domain";
import { DateField } from "./date-field";

const NOT_TRACKED = "none";
const todayISO = () => new Date().toLocaleDateString("en-CA");

// The account's last stated balance; undefined while it loads.
function useLastStated(accountId: string | undefined): BalanceEntry | null | undefined {
  const [stated, setStated] = useState<{ id: string; entry: BalanceEntry | null }>();
  useEffect(() => {
    if (!accountId) return;
    let live = true;
    getAccountBalances(accountId)
      .then((entries) => live && setStated({ id: accountId, entry: entries[0] ?? null }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [accountId]);
  return stated?.id === accountId ? stated?.entry : undefined;
}

// What saving does to the account, before it's saved.
function CashEffect({ account, amount, date }: { account: Account; amount: number; date: string }) {
  const stated = useLastStated(account.id);
  if (stated === undefined || !(amount > 0)) return null;
  const { counted, before, after } = cashAfterRefund(parseFloat(account.balance ?? "0"), amount, date, stated?.date ?? null);
  const price = (n: number) => formatPrice(n, account.currency);
  return (
    <p className="text-caption text-muted-foreground">
      {counted
        ? `You counted ${price(parseFloat(stated!.amount))} on ${withYear(stated!.date)}, after this, so ${account.name} stays at ${price(before)}.`
        : `${account.name} goes from ${price(before)} to ${price(after)}.`}
    </p>
  );
}

// A purchase paid back in cash: into a manual account, or money the user
// doesn't track, which only shrinks the purchase.
export function CashRefundForm({
  purchaseId,
  left,
  currency,
  busy,
  onSave,
}: {
  purchaseId: string;
  // What hasn't been paid back yet.
  left: number;
  currency: string;
  busy: boolean;
  onSave: (save: () => Promise<void>) => void;
}) {
  const { accounts, refundInCash } = useAppState();
  const manual = accounts.filter((a) => a.kind === "manual" && a.currency === currency);
  const [amount, setAmount] = useState(String(left));
  const [date, setDate] = useState(todayISO);
  const [accountId, setAccountId] = useState(manual[0]?.id ?? NOT_TRACKED);

  const account = manual.find((a) => a.id === accountId);
  const parsed = Number(amount.replace(",", "."));
  const valid = Number.isFinite(parsed) && parsed > 0 && date !== "";

  // Not a <form>: a logged transaction's sheet already is one.
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <Input
          aria-label={`Amount in ${currency}`}
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))}
          className="tabular-nums"
        />
        <DateField ariaLabel="Received on" value={date} max={todayISO()} onChange={(d) => d && setDate(d)} className="w-full" />
      </div>
      {manual.length > 0 && (
        <Select
          ariaLabel="Where the cash went"
          value={accountId}
          options={[
            ...manual.map((a) => ({ value: a.id, label: `Into ${a.name}` })),
            { value: NOT_TRACKED, label: "Not into an account here" },
          ]}
          onChange={setAccountId}
        />
      )}
      {account ? (
        <CashEffect account={account} amount={parsed} date={date} />
      ) : (
        <p className="text-caption text-muted-foreground">Only what you spent changes, not your balance.</p>
      )}
      <Button
        type="button"
        size="action"
        className="justify-center"
        disabled={busy || !valid}
        onClick={() =>
          onSave(() => refundInCash(purchaseId, { account_id: account?.id ?? null, amount: parsed, date }))
        }
      >
        Save
      </Button>
    </div>
  );
}
