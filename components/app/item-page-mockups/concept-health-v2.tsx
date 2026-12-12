"use client";

import { useId, useState } from "react";
import { ChevronsUpDown, Landmark, Plus, RotateCcw, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { TYPE_META, fromISO, shortDate } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { ItemIcon } from "../item-icon";
import { IdentityHeader } from "./identity-header";
import { ItemMetrics } from "./metric-cards";
import { INTERVAL_UNITS, type MockApi, type MockItem, dateLabel, isCancelled, money, splitInterval, statusOf } from "./mock-item";

// Health v1, refined: the same four metric cards; small header buttons on
// desktop and the centred identity with round actions on a phone; a real
// history, a one-tap cadence control and notes as a plain field.
export function ConceptHealthV2({ api }: { api: MockApi }) {
  return (
    <>
      <div className="@3xl:hidden">
        <Phone api={api} />
      </div>
      <div className="hidden @3xl:block">
        <Desktop api={api} />
      </div>
    </>
  );
}

function Phone({ api }: { api: MockApi }) {
  const notesId = useId();
  const focusNotes = () => {
    const el = document.getElementById(notesId);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.focus({ preventScroll: true });
  };
  return (
    <div className="flex flex-col gap-7 px-4 py-6">
      <IdentityHeader api={api} onNote={focusNotes} />
      <ItemMetrics api={api} />
      <Repeats api={api} />
      <Notes api={api} id={notesId} />
      <History api={api} />
    </div>
  );
}

function Desktop({ api }: { api: MockApi }) {
  const { item } = api;
  const cancelled = isCancelled(item);
  const canLog = !cancelled && item.source.kind === "manual";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-7 px-8 py-10">
      <header className="flex items-center justify-between gap-6">
        <div className="flex min-w-0 items-center gap-3">
          <ItemIcon item={item} size="md" />
          <div className="min-w-0">
            <h1 className="truncate text-title2 font-bold tracking-tight text-foreground">{item.name}</h1>
            <p className="text-footnote text-muted-foreground">
              {TYPE_META[item.type].label} · {item.source.kind === "bank" ? item.source.account : "Logged by you"}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {canLog && (
            <Button size="sm" onClick={api.logPayment}>
              <Plus />
              Log renewal
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={cancelled ? api.resume : api.cancel}>
            {cancelled ? <RotateCcw /> : <Undo2 />}
            {cancelled ? "Resubscribe" : "Mark cancelled"}
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Delete item"
            className="text-muted-foreground hover:text-destructive"
            onClick={() => toast("Deleting is off in mockups")}
          >
            <Trash2 />
          </Button>
        </div>
      </header>

      <ItemMetrics api={api} />

      <Repeats api={api} />
      <Notes api={api} />
      <History api={api} />
    </div>
  );
}

function Section({ title, trailing, children }: { title: string; trailing?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 className="text-headline font-semibold text-foreground">{title}</h2>
        {trailing && <span className="text-footnote tabular-nums text-muted-foreground">{trailing}</span>}
      </div>
      {children}
    </section>
  );
}

// "Every [2] [weeks]": any interval, not a fixed list of presets.
function Repeats({ api }: { api: MockApi }) {
  const { item } = api;
  const { count, unit } = splitInterval(item.intervalDays);
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (raw: string) => {
    const n = Math.round(Number(raw));
    if (n >= 1 && n <= 99) api.setInterval(n * unit.days);
    setDraft(null);
  };

  return (
    <Section title="Repeats">
      <div className="flex flex-wrap items-center gap-2 px-1 text-callout text-foreground">
        <span className="text-muted-foreground">Every</span>
        <Input
          aria-label="Interval count"
          inputMode="numeric"
          value={draft ?? String(count)}
          onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="h-8 w-12 text-center tabular-nums"
        />
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="field" className="gap-1" />}>
            {count === 1 ? unit.one : `${unit.one}s`}
            <ChevronsUpDown className="size-3.5 text-faint" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuRadioGroup
              value={String(unit.days)}
              onValueChange={(v) => api.setInterval(count * Number(v))}
            >
              {[...INTERVAL_UNITS].reverse().map((u) => (
                <DropdownMenuRadioItem key={u.days} value={String(u.days)}>
                  {count === 1 ? u.one : `${u.one}s`}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {!isCancelled(item) && item.nextDue && (
          <span className="text-footnote text-faint">· next on {dateLabel(item.nextDue)}</span>
        )}
      </div>
    </Section>
  );
}

function Notes({ api, id }: { api: MockApi; id?: string }) {
  return (
    <Section title="Notes">
      <Textarea
        id={id}
        value={api.item.notes}
        onChange={(e) => api.setNotes(e.target.value)}
        placeholder="Plan, who shares it, how to cancel…"
        rows={3}
        className="resize-none text-callout"
      />
    </Section>
  );
}

const PREVIEW = 6;

// The record, not a feature: plain muted rows at the end of the page.
function History({ api }: { api: MockApi }) {
  const { item } = api;
  const [expanded, setExpanded] = useState(false);
  const total = item.payments.reduce((s, p) => s + p.amount, 0);
  const shown = expanded ? item.payments : item.payments.slice(0, PREVIEW);
  const canLog = !isCancelled(item) && item.source.kind === "manual";

  const years: { year: number; payments: MockItem["payments"] }[] = [];
  for (const p of shown) {
    const year = fromISO(p.date).getFullYear();
    const group = years.at(-1);
    if (group?.year === year) group.payments.push(p);
    else years.push({ year, payments: [p] });
  }
  const multiYear = new Set(item.payments.map((p) => fromISO(p.date).getFullYear())).size > 1;

  return (
    <Section
      title="History"
      trailing={item.payments.length > 0 && `${item.payments.length} payments · ${money(total, item.currency)}`}
    >
      <div className="flex flex-col px-1 text-callout text-muted-foreground">
        <Upcoming item={item} />
        {item.payments.length === 0 ? (
          <p className="border-t border-border/60 py-3 text-footnote">
            No payments yet.{" "}
            {canLog ? (
              <button type="button" onClick={api.logPayment} className="font-medium text-accent">
                Log the first one
              </button>
            ) : (
              "They'll appear here as your bank reports them."
            )}
          </p>
        ) : (
          years.map(({ year, payments }) => (
            <div key={year}>
              {multiYear && <p className="pt-4 pb-1 text-footnote font-medium text-faint">{year}</p>}
              {payments.map((p) => {
                const prev = item.payments[item.payments.indexOf(p) + 1];
                const delta = prev ? p.amount - prev.amount : 0;
                return (
                  <div key={p.id} className="flex min-h-10 items-center gap-3 border-t border-border/60">
                    <span className="flex-1">{multiYear ? shortDate(p.date) : dateLabel(p.date)}</span>
                    {delta !== 0 && (
                      <span className="text-footnote tabular-nums text-faint">
                        {delta > 0 ? "+" : "−"}
                        {money(Math.abs(delta), item.currency)}
                      </span>
                    )}
                    {p.fromBank && <Landmark className="size-3.5 text-faint" aria-label="From your bank" />}
                    <span className="tabular-nums">{money(p.amount, item.currency)}</span>
                  </div>
                );
              })}
            </div>
          ))
        )}
        {item.payments.length > PREVIEW && (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="self-start border-t border-transparent pt-3 text-footnote font-medium text-accent"
          >
            {expanded ? "Show less" : `Show all ${item.payments.length}`}
          </button>
        )}
      </div>
    </Section>
  );
}

// The next expected payment, or when a cancelled one runs out.
function Upcoming({ item }: { item: MockItem }) {
  const status = statusOf(item);
  const when = item.status.kind === "ending" ? item.status.endsOn : item.nextDue;
  if (!when) return null;
  const overdue = status.tone === "overdue";
  return (
    <div className="flex min-h-10 items-center gap-3">
      <span className={cn("flex-1", overdue && "text-destructive")}>
        {item.status.kind === "ending" ? "Ends" : overdue ? "Overdue since" : "Next"} {dateLabel(when)}
        {item.estimated && <span className="text-faint"> · estimated</span>}
      </span>
      {item.status.kind === "active" && <span className="tabular-nums text-faint">{money(item.price, item.currency)}</span>}
    </div>
  );
}
