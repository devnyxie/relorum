"use client";

import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import type { ExpenseTransaction, TransactionEdit } from "@/lib/bank-api";
import { formatPrice, withYear } from "@/lib/domain";
import { fetchSimilarPage, labelledByHand, type LabelMatch, type SimilarOption } from "@/lib/labels-api";
import type { LabelScopeState } from "@/lib/use-label-scope";
import { displayName } from "@/lib/transaction-display";
import { cn } from "@/lib/utils";

const monthYear = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
  });

function span(o: SimilarOption): string {
  const from = monthYear(o.from);
  const to = monthYear(o.to);
  return from === to ? from : `${from} – ${to}`;
}

function amounts(o: SimilarOption): string {
  if (!o.currency) return "different currencies";
  if (o.low === o.high) return `${formatPrice(o.low, o.currency)} each`;
  return `${formatPrice(o.low, o.currency)} – ${formatPrice(o.high, o.currency)}`;
}

function payments(n: number): string {
  return `${n.toLocaleString()} ${n === 1 ? "payment" : "payments"}`;
}

function matchLabel(match: LabelMatch, scope: LabelScopeState, tx: ExpenseTransaction): string {
  const payee = scope.similar?.payee || "this payee";
  if (match === "payee") return scope.similar?.by_name ? `Every entry named “${payee}”` : `Everything from ${payee}`;
  if (match === "amount") return `${payee} at about ${formatPrice(Math.abs(parseFloat(tx.amount)), tx.currency)}`;
  return "Only this payment";
}

// The line under the edited fields that says what else the edit reaches,
// before anything is opened.
export function ScopeSummaryRow({ scope, onOpen }: { scope: LabelScopeState; onOpen: () => void }) {
  const { option, others, future, similar } = scope;
  const payee = similar?.payee || "similar";
  const title =
    option && others > 0
      ? `Also apply to ${others.toLocaleString()} other ${payee} ${others === 1 ? "payment" : "payments"}${future ? ", and future ones" : ""}`
      : option && future
        ? `Also apply to future ${payee} payments`
        : "Only this payment";
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-left outline-none transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-footnote font-medium text-foreground">{title}</span>
        <span className="block text-caption text-muted-foreground">
          {option ? `${span(option)} · ${amounts(option)}` : "Tap to pick similar payments"}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
    </button>
  );
}

function MatchPicker({ scope, tx }: { scope: LabelScopeState; tx: ExpenseTransaction }) {
  const choices: { match: LabelMatch; detail: string }[] = [
    ...(scope.similar?.options ?? []).map((o) => ({
      match: o.match,
      detail: `${payments(o.count)} · ${amounts(o)}`,
    })),
    { match: "one", detail: "Leave the others as they are" },
  ];
  return (
    <div role="radiogroup" aria-label="Which payments" className="flex flex-col gap-1.5">
      {choices.map((c) => {
        const active = scope.match === c.match;
        return (
          <button
            key={c.match}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => scope.setMatch(c.match)}
            className={cn(
              "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              active ? "border-accent bg-accent/10" : "border-border hover:bg-raised",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "flex size-4 shrink-0 items-center justify-center rounded-full border",
                active ? "border-accent" : "border-border",
              )}
            >
              {active && <span className="size-2 rounded-full bg-accent" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-footnote font-medium text-foreground">{matchLabel(c.match, scope, tx)}</span>
              <span className="block text-caption text-muted-foreground">{c.detail}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

// Why a row isn't simply relabelled: the user named it themselves, or an
// item names it.
function rowNote(t: ExpenseTransaction, edit: TransactionEdit | null): string | null {
  if (t.title_source === "manual" && t.clean_merchant_name) return `You named this “${t.clean_merchant_name}”`;
  if (t.category_source === "manual" && t.category) return `You set ${t.category}`;
  if (edit?.title && t.tracked_item_name) return `Keeps its item's name, ${t.tracked_item_name}`;
  return null;
}

// The payments the match takes, to untick; keyed by match, so a new match
// starts a new list.
function SimilarRows({
  tx,
  scope,
  edit,
}: {
  tx: ExpenseTransaction;
  scope: LabelScopeState;
  edit: TransactionEdit | null;
}) {
  const match = scope.match;
  const [rows, setRows] = useState<ExpenseTransaction[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(match !== "one");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (match === "one") return;
    let cancelled = false;
    fetchSimilarPage(tx.id, match, 0)
      .then((page) => {
        if (cancelled) return;
        setRows(page.transactions);
        setHasMore(page.has_more);
      })
      .catch(() => !cancelled && setFailed(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [tx.id, match]);

  async function loadMore() {
    if (match === "one") return;
    setLoading(true);
    setFailed(false);
    try {
      const page = await fetchSimilarPage(tx.id, match, rows.length);
      setRows((prev) => [...prev, ...page.transactions]);
      setHasMore(page.has_more);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  if (match === "one" || !scope.option) return null;
  const total = scope.option.count;

  return (
    <section aria-label="Payments" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-footnote font-medium text-foreground">
          {scope.others.toLocaleString()} of {total.toLocaleString()} selected
        </h3>
        {scope.someExcluded && (
          <button type="button" onClick={scope.selectAll} className="text-caption text-accent hover:underline">
            Select all
          </button>
        )}
      </div>
      {scope.option.hand > 0 && (
        <p className="text-caption text-muted-foreground">
          Payments you labelled yourself stay as they are unless you tick them.
        </p>
      )}
      <ul className="divide-y divide-border rounded-lg border border-border">
        {rows.map((t) => {
          const hand = labelledByHand(t);
          const picked = scope.isPicked(t.id, hand);
          const note = rowNote(t, edit);
          const id = `similar-${t.id}`;
          return (
            <li key={t.id}>
              <label htmlFor={id} className="flex cursor-pointer items-start gap-3 px-3 py-2.5">
                <Checkbox
                  id={id}
                  checked={picked}
                  onCheckedChange={(checked) => scope.toggle(t.id, hand, checked)}
                  className="mt-0.5"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-footnote text-foreground">{displayName(t) || "—"}</span>
                    <span className="shrink-0 text-footnote tabular-nums text-foreground">
                      {formatPrice(Math.abs(parseFloat(t.amount)), t.currency)}
                    </span>
                  </span>
                  <span className="block truncate text-caption text-muted-foreground">
                    {[t.booking_date && withYear(t.booking_date), t.category ?? "Uncategorized"]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  {note && <span className="mt-0.5 block text-caption text-accent">{note}</span>}
                </span>
              </label>
            </li>
          );
        })}
        {rows.length === 0 && !loading && !failed && (
          <li className="px-3 py-2.5 text-caption text-muted-foreground">Nothing else matches.</li>
        )}
      </ul>
      {failed && (
        <Button variant="outline" size="sm" onClick={() => void loadMore()}>
          Couldn&rsquo;t load them. Try again
        </Button>
      )}
      {hasMore && !failed && (
        <Button variant="outline" size="sm" disabled={loading} onClick={() => void loadMore()}>
          {loading ? "Loading…" : "Show more"}
        </Button>
      )}
    </section>
  );
}

// Which similar payments the edit reaches, and whether new ones from the
// payee are labelled the same way.
export function ApplyToPanel({
  tx,
  scope,
  edit,
}: {
  tx: ExpenseTransaction;
  scope: LabelScopeState;
  edit: TransactionEdit | null;
}) {
  const payee = scope.similar?.payee || "this payee";
  return (
    <div className="flex flex-col gap-5">
      <MatchPicker scope={scope} tx={tx} />
      {scope.match !== "one" && !scope.similar?.by_name && (
        <section aria-label="Future payments" className="flex flex-col gap-1.5">
          <h3 className="text-caption font-medium uppercase tracking-wide text-muted-foreground">Future payments</h3>
          <div className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5">
            <label htmlFor="label-future" className="min-w-0 flex-1 text-footnote text-foreground">
              Label new {payee} payments this way too
            </label>
            <Switch id="label-future" checked={scope.future} onCheckedChange={scope.setFuture} />
          </div>
        </section>
      )}
      <SimilarRows key={scope.match} tx={tx} scope={scope} edit={edit} />
    </div>
  );
}
