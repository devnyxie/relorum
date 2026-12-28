"use client";

import { useCallback, useEffect, useState } from "react";
import { Banknote, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppState } from "@/lib/app-state";
import { formatPrice, withYear } from "@/lib/domain";
import {
  getRefundCandidates,
  getRefunds,
  linkRefund,
  unlinkRefund,
  type RefundPayment,
  type Refunds,
} from "@/lib/refunds-api";
import { saveWithFeedback } from "@/lib/save";
import { CashRefundForm } from "./cash-refund-form";
import { PaymentSearch } from "./payment-search";

const SEARCH_DEBOUNCE_MS = 250;
const SHOWN = 6;

function useCandidates(transactionId: string, query: string): RefundPayment[] | undefined {
  const [found, setFound] = useState<RefundPayment[]>();
  useEffect(() => {
    let live = true;
    const timer = setTimeout(
      () => {
        getRefundCandidates(transactionId, query)
          .then((list) => live && setFound(list.slice(0, SHOWN)))
          .catch(() => live && setFound([]));
      },
      query ? SEARCH_DEBOUNCE_MS : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [transactionId, query]);
  return found;
}

// Which way the other side of the refund went, as the user sees it.
const signed = (p: RefundPayment, purchase: boolean) =>
  `${purchase ? "+" : "−"}${formatPrice(parseFloat(p.amount), p.currency)}`;

function RefundPicker({
  transactionId,
  purchase,
  busy,
  onPick,
}: {
  transactionId: string;
  purchase: boolean;
  busy: boolean;
  onPick: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const candidates = useCandidates(transactionId, query.trim());
  return (
    <PaymentSearch
      query={query}
      onQueryChange={setQuery}
      payments={candidates?.map((p) => ({ id: p.id, name: p.name, date: p.date, amount: signed(p, purchase) }))}
      busy={busy}
      onPick={onPick}
    />
  );
}

function PaymentRow({ payment, purchase, action }: { payment: RefundPayment; purchase: boolean; action: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-footnote">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-foreground">{payment.kind === "untracked" ? "In cash" : payment.name || "—"}</span>
        <span className="text-caption text-muted-foreground">
          <span className="tabular-nums">{signed(payment, purchase)}</span> · {withYear(payment.date)}
        </span>
      </span>
      {action}
    </div>
  );
}

// What paid a purchase back, or which purchases money in paid back. Links
// save at once; onChanged says the spending figures moved.
export function RefundSection({
  transactionId,
  purchase,
  currency,
  onChanged,
}: {
  transactionId: string;
  // A purchase, rather than money in.
  purchase: boolean;
  currency: string;
  onChanged?: () => void;
}) {
  const [refunds, setRefunds] = useState<Refunds | null>(null);
  const { undoCashRefund } = useAppState();
  const [adding, setAdding] = useState<"payment" | "cash" | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => getRefunds(transactionId).then(setRefunds), [transactionId]);
  useEffect(() => {
    let live = true;
    getRefunds(transactionId)
      .then((r) => live && setRefunds(r))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [transactionId]);

  async function change(apply: () => Promise<void>) {
    setBusy(true);
    const ok = await saveWithFeedback(async () => {
      await apply();
      await load();
    });
    setBusy(false);
    if (!ok) return;
    setAdding(null);
    onChanged?.();
  }

  const remove = (p: RefundPayment) =>
    change(() => (p.kind === "logged" ? undoCashRefund(transactionId, p.id) : unlinkRefund(transactionId, p.id)));

  if (!refunds) return null;
  const { links, left, suggestion } = refunds;
  const open = parseFloat(left) > 0;
  const leftText = formatPrice(parseFloat(left), currency);

  return (
    <section aria-label={purchase ? "Paid back" : "Pays back"} className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <div className="flex items-center gap-3">
        <Undo2 className="size-4 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="text-footnote font-medium text-foreground">
            {purchase ? (links.length ? "Paid back" : "Was this paid back?") : links.length ? "Pays back" : "Does this pay you back?"}
          </div>
          <div className="text-caption text-muted-foreground">
            {links.length === 0
              ? "A refund, or someone covering it. Not your own money moved between accounts."
              : purchase
                ? `${leftText} counts as spent`
                : open
                  ? `${leftText} not matched to a purchase`
                  : "All of it matched to purchases"}
          </div>
        </div>
        {(adding || open) && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setAdding(adding ? null : "payment")}>
            {adding ? "Cancel" : links.length ? "Add" : "Find it"}
          </Button>
        )}
      </div>
      {links.map((p) => (
        <PaymentRow
          key={p.id}
          payment={p}
          purchase={purchase}
          action={
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => remove(p)}>
              {p.kind === "payment" ? "Unlink" : "Remove"}
            </Button>
          }
        />
      ))}
      {adding === "cash" ? (
        <CashRefundForm
          purchaseId={transactionId}
          left={parseFloat(left)}
          currency={currency}
          busy={busy}
          onSave={change}
        />
      ) : adding === "payment" ? (
        <div className="flex flex-col gap-2">
          {purchase && (
            <Button type="button" variant="outline" size="action" onClick={() => setAdding("cash")}>
              <Banknote />
              Paid back in cash
            </Button>
          )}
          <RefundPicker
            transactionId={transactionId}
            purchase={purchase}
            busy={busy}
            onPick={(id) => change(() => linkRefund(transactionId, id))}
          />
        </div>
      ) : (
        suggestion && (
          <PaymentRow
            payment={suggestion}
            purchase={purchase}
            action={
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => change(() => linkRefund(transactionId, suggestion.id))}>
                Yes, link it
              </Button>
            }
          />
        )
      )}
    </section>
  );
}
