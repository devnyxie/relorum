"use client";

import { useId, useState } from "react";
import { CalendarClock, ChevronsUpDown, Landmark, Plus, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { TYPE_META, fromISO, shortDate } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { ItemIcon } from "../item-icon";
import { IdentityHeader } from "./identity-header";
import { CycleBar, MetricCard, MetricSub, MetricValue, MonthBars, NoData } from "./metric-cards";
import {
  INTERVAL_UNITS,
  type MockApi,
  type MockItem,
  cadenceOf,
  dateLabel,
  daysUntil,
  isCancelled,
  money,
  paidThisYear,
  splitInterval,
  statusOf,
} from "./mock-item";

// v3 with two cards - money and time - and no Status row: a cancelled
// item says so in a banner and the rest of the page goes quiet.
export function ConceptHealthV4({ api }: { api: MockApi }) {
  const metrics = <Metrics item={api.item} />;
  return (
    <>
      <div className="@3xl:hidden">
        <Phone api={api} metrics={metrics} />
      </div>
      <div className="hidden @3xl:block">
        <Desktop api={api} metrics={metrics} />
      </div>
    </>
  );
}

function Metrics({ item }: { item: MockItem }) {
  const color = TYPE_META[item.type].colorVar;
  const cadence = cadenceOf(item);
  const status = statusOf(item);
  const thisYear = paidThisYear(item);
  const due = item.status.kind === "ending" ? item.status.endsOn : item.nextDue;
  const dueColor = status.tone === "overdue" ? "var(--destructive)" : isCancelled(item) ? "var(--muted-foreground)" : color;

  return (
    <div className="grid gap-3 @3xl:grid-cols-2">
      <MetricCard
        icon={<Wallet />}
        label="Price"
        color={color}
        time={cadence.word}
        chart={thisYear > 0 && <MonthBars item={item} color={color} />}
      >
        <MetricValue amount={money(item.price, item.currency)} unit={`/ ${cadence.unit}`} />
        {cadence.per && (
          <MetricSub>
            {cadence.per.unit === "mo" && "≈ "}
            {money(cadence.per.amount, item.currency)} {cadence.per.unit === "yr" ? "a year" : "a month"}
          </MetricSub>
        )}
        <MetricSub>{thisYear > 0 ? `${money(thisYear, item.currency)} paid in ${new Date().getFullYear()}` : "Nothing paid yet"}</MetricSub>
      </MetricCard>

      <MetricCard
        icon={<CalendarClock />}
        label={item.status.kind === "ending" ? "Ends" : "Next renewal"}
        color={dueColor}
        time={due ? dateLabel(due) : undefined}
        chart={due && <CycleBar item={item} color={dueColor} />}
      >
        {due ? (
          <MetricValue
            amount={String(Math.abs(daysUntil(due)))}
            unit={daysUntil(due) < 0 ? "days overdue" : item.status.kind === "ending" ? "days left" : "days"}
          />
        ) : (
          <NoData>Ended</NoData>
        )}
        {item.estimated && <MetricSub>Estimated until the first payment</MetricSub>}
      </MetricCard>
    </div>
  );
}

// The one place cancelled state is spelled out. Neutral, not red: it's a
// record of what you did, not a problem.
function CancelledBanner({ api, action = true }: { api: MockApi; action?: boolean }) {
  const { item } = api;
  if (item.status.kind === "active") return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted/60 px-4 py-3 ring-1 ring-foreground/10">
      <div className="flex min-w-0 flex-col">
        <p className="text-callout font-semibold text-foreground">Cancelled</p>
        <p className="text-footnote text-muted-foreground">
          {item.status.kind === "ending"
            ? `Paid until ${dateLabel(item.status.endsOn)}. Nothing is expected after that, and it's left out of your totals.`
            : `Ended ${dateLabel(item.status.endedOn)}. It's left out of your totals.`}
        </p>
      </div>
      {action && (
        <Button size="sm" variant="outline" onClick={api.resume}>
          Resubscribe
        </Button>
      )}
    </div>
  );
}

// Everything but notes goes quiet once cancelled.
function Quiet({ item, children }: { item: MockItem; children: React.ReactNode }) {
  return <div className={cn("flex flex-col gap-7 transition-opacity", isCancelled(item) && "opacity-55 saturate-0")}>{children}</div>;
}

function Phone({ api, metrics }: { api: MockApi; metrics: React.ReactNode }) {
  const notesId = useId();
  const focusNotes = () => {
    const el = document.getElementById(notesId);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.focus({ preventScroll: true });
  };
  return (
    <div className="flex flex-col gap-7 px-4 py-6">
      <IdentityHeader api={api} onNote={focusNotes} />
      <CancelledBanner api={api} action={false} />
      <Quiet item={api.item}>
        {metrics}
        <Details api={api} />
      </Quiet>
      <Notes api={api} id={notesId} />
      <Quiet item={api.item}>
        <History item={api.item} onLog={api.logPayment} />
      </Quiet>
    </div>
  );
}

function Desktop({ api, metrics }: { api: MockApi; metrics: React.ReactNode }) {
  const { item } = api;
  const cancelled = isCancelled(item);
  const canLog = !cancelled && item.source.kind === "manual";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-7 px-8 py-10">
      <header className="flex items-center justify-between gap-6">
        <div className="flex min-w-0 items-center gap-3">
          <ItemIcon item={item} size="md" className={cn(cancelled && "saturate-0")} />
          <div className="min-w-0">
            <h1 className="truncate text-title2 font-bold tracking-tight text-foreground">{item.name}</h1>
            <p className="text-footnote text-muted-foreground">
              {TYPE_META[item.type].label}
              {item.tags.length > 0 && ` · ${item.tags.join(", ")}`}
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
          {!cancelled && (
            <Button size="sm" variant="outline" onClick={api.cancel}>
              Mark cancelled
            </Button>
          )}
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

      <CancelledBanner api={api} />
      <Quiet item={item}>
        {metrics}
        <Details api={api} />
      </Quiet>
      <Notes api={api} />
      <Quiet item={item}>
        <History item={item} onLog={api.logPayment} />
      </Quiet>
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

// Label on the left, value or control on the right, hairlines between.
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-10 grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-3 border-t border-border/60 py-1.5 first:border-t-0">
      <span className="text-muted-foreground">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-foreground">{children}</div>
    </div>
  );
}

const Faint = ({ children }: { children: React.ReactNode }) => <span className="text-footnote text-faint">{children}</span>;

function Details({ api }: { api: MockApi }) {
  const { item } = api;
  const [calendar, setCalendar] = useState("auto");

  return (
    <Section title="Details">
      <div className="flex flex-col px-1 text-callout">
        <Row label="Repeats">
          <RepeatsControl api={api} />
          {!isCancelled(item) && item.nextDue && <Faint>next {dateLabel(item.nextDue)}</Faint>}
        </Row>
        <Row label="Paid from">
          {item.source.kind === "bank" ? (
            <>
              <span>{item.source.account}</span>
              <Faint>{item.source.merchant}</Faint>
            </>
          ) : (
            <>
              <span>Manual</span>
              <button type="button" className="text-footnote font-medium text-accent">
                Link a bank payment
              </button>
            </>
          )}
        </Row>
        <Row label="Show on Calendar">
          <InlineSelect
            value={calendar}
            onChange={setCalendar}
            options={[
              { value: "auto", label: "Automatically" },
              { value: "always", label: "Always" },
              { value: "never", label: "Never" },
            ]}
          />
        </Row>
        <Row label="Tags">
          {item.tags.length ? <span>{item.tags.join(", ")}</span> : <Faint>None</Faint>}
          <button type="button" className="text-footnote font-medium text-accent">
            {item.tags.length ? "Edit" : "Add"}
          </button>
        </Row>
        <Row label="Tracking since">{dateLabel(item.startedOn)}</Row>
      </div>
    </Section>
  );
}

const PRESETS = [
  { days: 7, label: "Weekly" },
  { days: 30, label: "Monthly" },
  { days: 90, label: "Every 3 months" },
  { days: 180, label: "Every 6 months" },
  { days: 365, label: "Yearly" },
];

// The common cadences in one menu; "Custom…" reveals a count and a unit.
function RepeatsControl({ api }: { api: MockApi }) {
  const { item } = api;
  const preset = PRESETS.find((p) => p.days === item.intervalDays);
  const [custom, setCustom] = useState(!preset);
  const { count, unit } = splitInterval(item.intervalDays);
  const [draft, setDraft] = useState<string | null>(null);
  const unitLabel = (one: string) => one.charAt(0).toUpperCase() + one.slice(1) + "s";

  return (
    <>
      <InlineSelect
        value={custom ? "custom" : String(item.intervalDays)}
        onChange={(v) => {
          if (v === "custom") return setCustom(true);
          setCustom(false);
          api.setInterval(Number(v));
        }}
        options={[...PRESETS.map((p) => ({ value: String(p.days), label: p.label })), { value: "custom", label: "Custom…", separated: true }]}
      />
      {custom && (
        <span className="flex items-center gap-1.5">
          <span className="text-muted-foreground">every</span>
          <Input
            aria-label="How many"
            inputMode="numeric"
            value={draft ?? String(count)}
            onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
            onBlur={(e) => {
              const n = Math.round(Number(e.target.value));
              if (n >= 1 && n <= 99) api.setInterval(n * unit.days);
              setDraft(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="h-7 w-11 px-1 text-center tabular-nums"
          />
          <InlineSelect
            value={String(unit.days)}
            onChange={(v) => api.setInterval(count * Number(v))}
            options={[...INTERVAL_UNITS].reverse().map((u) => ({ value: String(u.days), label: unitLabel(u.one) }))}
          />
        </span>
      )}
    </>
  );
}

// A value that opens its menu - reads as text in the row, not as a form box.
function InlineSelect({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; separated?: boolean }[];
}) {
  const current = options.find((o) => o.value === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="-mx-1.5 inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-callout text-foreground transition-colors hover:bg-muted aria-expanded:bg-muted"
          />
        }
      >
        {current?.label}
        <ChevronsUpDown className="size-3 text-faint" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => onChange(String(v))}>
          {options.map((o) => (
            <div key={o.value}>
              {o.separated && <DropdownMenuSeparator />}
              <DropdownMenuRadioItem value={o.value}>{o.label}</DropdownMenuRadioItem>
            </div>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Notes({ api, id }: { api: MockApi; id?: string }) {
  return (
    <Section title="Notes">
      <Textarea
        id={id}
        value={api.item.notes}
        onChange={(e) => api.setNotes(e.target.value)}
        placeholder="Plan, who shares it, how to cancel"
        rows={3}
        className="resize-none text-callout"
      />
    </Section>
  );
}

const PREVIEW = 6;

// The record, kept quiet: what's next, then every payment, newest first.
function History({ item, onLog }: { item: MockItem; onLog: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const total = item.payments.reduce((s, p) => s + p.amount, 0);
  const shown = expanded ? item.payments : item.payments.slice(0, PREVIEW);
  const canLog = !isCancelled(item) && item.source.kind === "manual";
  const multiYear = new Set(item.payments.map((p) => fromISO(p.date).getFullYear())).size > 1;
  const first = item.payments.at(-1);

  const years: { year: number; payments: MockItem["payments"] }[] = [];
  for (const p of shown) {
    const year = fromISO(p.date).getFullYear();
    const group = years.at(-1);
    if (group?.year === year) group.payments.push(p);
    else years.push({ year, payments: [p] });
  }

  return (
    <Section
      title="History"
      trailing={first && `${money(total, item.currency)} since ${dateLabel(first.date)}`}
    >
      <div className="flex flex-col px-1 text-callout text-muted-foreground">
        <Upcoming item={item} />
        {item.payments.length === 0 ? (
          <p className="border-t border-border/60 py-3 text-footnote">
            No payments yet.{" "}
            {canLog ? (
              <button type="button" onClick={onLog} className="font-medium text-accent">
                Log the first one
              </button>
            ) : (
              "Your bank adds them as they're charged."
            )}
          </p>
        ) : (
          years.map(({ year, payments }) => (
            <div key={year}>
              {multiYear && <p className="pt-4 pb-1 text-footnote font-medium text-faint">{year}</p>}
              {payments.map((p) => {
                const prev = item.payments[item.payments.indexOf(p) + 1];
                const changed = prev && prev.amount !== p.amount;
                return (
                  <div key={p.id} className="flex min-h-10 items-center gap-3 border-t border-border/60">
                    <span className="flex-1">{multiYear ? shortDate(p.date) : dateLabel(p.date)}</span>
                    {changed && <Faint>was {money(prev.amount, item.currency)}</Faint>}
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
            className="self-start pt-3 text-footnote font-medium text-accent"
          >
            {expanded ? "Show less" : `Show all ${item.payments.length}`}
          </button>
        )}
      </div>
    </Section>
  );
}

function Upcoming({ item }: { item: MockItem }) {
  const status = statusOf(item);
  const when = item.status.kind === "ending" ? item.status.endsOn : item.nextDue;
  if (!when) return null;
  const overdue = status.tone === "overdue";
  return (
    <div className="flex min-h-10 items-center gap-3">
      <span className={cn("flex-1", overdue && "text-destructive")}>
        {item.status.kind === "ending" ? "Ends" : overdue ? "Overdue since" : "Next"} {dateLabel(when)}
        {item.status.kind === "ending" && <span className="text-faint"> · nothing after</span>}
        {item.estimated && <span className="text-faint"> · estimated</span>}
      </span>
      {item.status.kind === "active" && <span className="tabular-nums text-faint">{money(item.price, item.currency)}</span>}
    </div>
  );
}
