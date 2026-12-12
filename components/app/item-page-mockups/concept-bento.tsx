"use client";

import { CalendarClock, Landmark, Link2, ReceiptText, RefreshCw, Wallet } from "lucide-react";
import { TYPE_META } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ItemIcon } from "../item-icon";
import { CadenceMenu } from "./cadence-menu";
import { GhostBars, PriceBars } from "./metric-cards";
import { type MockApi, dateLabel, cadenceOf, isCancelled, money, paidTotal, statusOf } from "./mock-item";

// iOS widgets: every fact is a tile with the same anatomy (label, one
// value, one line of detail), so sizes can't drift - the tile decides them.
export function ConceptBento({ api }: { api: MockApi }) {
  const { item } = api;
  const cadence = cadenceOf(item);
  const status = statusOf(item);
  const cancelled = isCancelled(item);
  const color = TYPE_META[item.type].colorVar;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 @2xl:px-6 @2xl:py-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <ItemIcon item={item} size="lg" />
          <div>
            <h1 className="text-title3 font-semibold tracking-tight text-foreground">{item.name}</h1>
            <p className="text-footnote text-muted-foreground">
              {TYPE_META[item.type].label}
              {item.tags.length > 0 && ` · ${item.tags.join(", ")}`}
            </p>
          </div>
        </div>
        {!cancelled && item.source.kind === "manual" && (
          <Button size="lg" className="w-full @md:w-auto" onClick={api.logPayment}>
            <RefreshCw />
            Log renewal
          </Button>
        )}
      </header>

      <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
        <Tile className="col-span-2" icon={<Wallet />} label="Price">
          <Value>
            {money(item.price, item.currency)}
            <span className="ml-1 text-subhead font-normal text-muted-foreground">/ {cadence.unit}</span>
          </Value>
          <Detail>
            <CadenceMenu api={api} className="text-footnote" align="start" />
            {cadence.per && (
              <span className="tabular-nums">
                {" "}
                · {cadence.per.unit === "mo" && "≈ "}
                {money(cadence.per.amount, item.currency)} / {cadence.per.unit}
              </span>
            )}
          </Detail>
        </Tile>

        <Tile
          className="col-span-2"
          icon={<CalendarClock />}
          label={item.status.kind === "ending" ? "Ends" : "Next renewal"}
          tone={status.tone === "overdue" ? "alert" : undefined}
        >
          <Value>
            {item.status.kind === "ending"
              ? dateLabel(item.status.endsOn)
              : item.nextDue
                ? dateLabel(item.nextDue)
                : "None"}
          </Value>
          <Detail>
            {status.text}
            {item.estimated && " · estimated"}
          </Detail>
        </Tile>

        <Tile className="col-span-2 @2xl:row-span-2" icon={<ReceiptText />} label="Payments">
          {item.payments.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-center">
              <GhostBars color={color} />
              <p className="text-callout text-foreground">No payments yet</p>
              <p className="max-w-56 text-footnote text-muted-foreground">
                Each payment becomes a bar here, so price changes stand out.
              </p>
            </div>
          ) : (
            <>
              <Value>{money(paidTotal(item), item.currency)}</Value>
              <Detail>
                paid over {item.payments.length} {item.payments.length === 1 ? "payment" : "payments"}
              </Detail>
              <PriceBars item={item} color={color} />
              <ul className="mt-1 flex flex-col divide-y divide-border">
                {item.payments.slice(0, 4).map((p) => (
                  <li key={p.id} className="flex justify-between py-2 text-footnote tabular-nums">
                    <span className="text-muted-foreground">{dateLabel(p.date)}</span>
                    <span className="text-foreground">{money(p.amount, item.currency)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Tile>

        <Tile icon={item.source.kind === "bank" ? <Landmark /> : <Link2 />} label="Source">
          <Value small>{item.source.kind === "bank" ? item.source.account : "Manual"}</Value>
          <Detail>
            {item.source.kind === "bank" ? (
              item.source.merchant
            ) : (
              <button type="button" className="text-accent">
                Link a bank payment
              </button>
            )}
          </Detail>
        </Tile>

        <Tile label="Subscription">
          <Value small>{cancelled ? "Cancelled" : "Active"}</Value>
          <Detail>
            <button
              type="button"
              onClick={cancelled ? api.resume : api.cancel}
              className="font-medium text-foreground underline decoration-faint underline-offset-2 hover:decoration-foreground"
            >
              {cancelled ? "Resubscribe" : "I cancelled it"}
            </button>
          </Detail>
        </Tile>

        <Tile className="col-span-2" label="Notes">
          <textarea
            value={item.notes}
            onChange={(e) => api.setNotes(e.target.value)}
            placeholder="Plan, login, how to cancel…"
            rows={2}
            className="w-full resize-none bg-transparent text-callout text-foreground placeholder:text-faint focus:outline-none"
          />
        </Tile>
      </div>
    </div>
  );
}

function Tile({
  icon,
  label,
  tone,
  className,
  children,
}: {
  icon?: React.ReactNode;
  label: string;
  tone?: "alert";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "flex min-h-32 flex-col gap-1 rounded-2xl bg-card p-4 ring-1 ring-foreground/8",
        tone === "alert" && "ring-destructive/40",
        className,
      )}
    >
      <h2
        className={cn(
          "mb-1 flex items-center gap-1.5 text-footnote font-medium text-muted-foreground [&_svg]:size-3.5",
          tone === "alert" && "text-destructive",
        )}
      >
        {icon}
        {label}
      </h2>
      {children}
    </section>
  );
}

function Value({ small, children }: { small?: boolean; children: React.ReactNode }) {
  return (
    <p className={cn("font-semibold tabular-nums tracking-tight text-foreground", small ? "text-headline" : "text-title2")}>
      {children}
    </p>
  );
}

function Detail({ children }: { children: React.ReactNode }) {
  return <p className="text-footnote text-muted-foreground">{children}</p>;
}
