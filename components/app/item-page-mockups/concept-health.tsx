"use client";

import { ChevronRight, Landmark, Plus } from "lucide-react";
import { TYPE_META } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { ItemIcon } from "../item-icon";
import { CadenceMenu } from "./cadence-menu";
import { ItemMetrics } from "./metric-cards";
import { type MockApi, dateLabel, isCancelled, money } from "./mock-item";

// Apple Health's Summary: one metric per card, each with the same three
// lines (label + time, big value + unit, a small chart on the right). With
// no data a card says so in place instead of the page hiding it.
export function ConceptHealth({ api }: { api: MockApi }) {
  const { item } = api;
  const canLog = !isCancelled(item) && item.source.kind === "manual";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 @3xl:px-8 @3xl:py-10">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <ItemIcon item={item} size="md" />
          <div className="min-w-0">
            <h1 className="truncate text-title2 font-bold tracking-tight text-foreground">{item.name}</h1>
            <p className="text-footnote text-muted-foreground">
              {TYPE_META[item.type].label} · {item.source.kind === "bank" ? item.source.account : "Logged by you"}
            </p>
          </div>
        </div>
        {canLog && (
          <Button size="sm" variant="secondary" onClick={api.logPayment}>
            <Plus />
            Log
          </Button>
        )}
      </header>

      <ItemMetrics api={api} />

      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-headline font-semibold text-foreground">All payments</h2>
        <div className="divide-y divide-border overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/8">
          {item.payments.length === 0 ? (
            <div className="flex flex-col items-center gap-1 px-6 py-8 text-center">
              <p className="text-callout font-medium text-foreground">No Data</p>
              <p className="text-footnote text-muted-foreground">Payments you log or your bank reports appear here.</p>
            </div>
          ) : (
            item.payments.slice(0, 6).map((p) => (
              <div key={p.id} className="flex min-h-11 items-center gap-3 px-4 text-callout">
                <span className="flex-1 text-foreground">{dateLabel(p.date)}</span>
                {p.fromBank && <Landmark className="size-3.5 text-faint" />}
                <span className="tabular-nums text-muted-foreground">{money(p.amount, item.currency)}</span>
              </div>
            ))
          )}
          {item.payments.length > 6 && (
            <button type="button" className="flex min-h-11 w-full items-center px-4 text-callout text-accent">
              Show all {item.payments.length}
              <ChevronRight className="ml-auto size-4 text-faint" />
            </button>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-headline font-semibold text-foreground">Options</h2>
        <div className="divide-y divide-border overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/8">
          <div className="flex min-h-11 items-center justify-between px-4 text-callout">
            <span className="text-foreground">Repeats</span>
            <CadenceMenu api={api} className="text-callout text-muted-foreground" />
          </div>
          <button type="button" className="flex min-h-11 w-full items-center px-4 text-callout text-foreground">
            Notes
            <span className="ml-auto max-w-48 truncate text-muted-foreground">{item.notes || "None"}</span>
            <ChevronRight className="ml-2 size-4 text-faint" />
          </button>
          <button
            type="button"
            onClick={isCancelled(item) ? api.resume : api.cancel}
            className="flex min-h-11 w-full items-center px-4 text-callout text-accent"
          >
            {isCancelled(item) ? "Resubscribe" : "Mark as Cancelled"}
          </button>
        </div>
      </section>
    </div>
  );
}
