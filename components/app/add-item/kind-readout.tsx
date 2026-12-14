"use client";

import { addDays, formatPrice, fromISO, relativeLabel, shortDate, toISO, withYear } from "@/lib/domain";
import { CADENCE_PRESETS, formatInterval, presetForDays } from "@/lib/interval";
import { lastPaymentAfter, paymentsBetween } from "@/lib/endings";
import { type ItemDraft, parseAmount } from "@/lib/item-kinds";
import { InlineChoice, InlineDate, InlineNumber } from "./inline-controls";

const MONTH_DAYS = 30.4;
const monthsOf = (days: number) => Math.max(1, Math.round(days / MONTH_DAYS));

function Strong({ children }: { children: React.ReactNode }) {
  return <span className="font-medium text-foreground tabular-nums">{children}</span>;
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-footnote text-muted-foreground">
      {label}
      {children}
    </span>
  );
}

// What the item says about itself, in the words that kind is thought about
// in. Values you can change are tappable right here; when the bank decides
// them (locked) they are plain text.
export function KindReadout({
  draft,
  currency,
  onChange,
  locked,
}: {
  draft: ItemDraft;
  currency: string;
  onChange: (patch: Partial<ItemDraft>) => void;
  locked: boolean;
}) {
  const { kind } = draft;
  const amount = parseAmount(draft.amount);
  const midpoint = Math.round((draft.rangeMin + draft.rangeMax) / 2);
  const around = shortDate(toISO(addDays(fromISO(draft.date), midpoint)));

  const date = (label: string) =>
    locked ? <Strong>{shortDate(draft.date)}</Strong> : <InlineDate kind={kind} ariaLabel={label} value={draft.date} onChange={(date) => onChange({ date })} />;

  // The end isn't the bank's to know, so it stays editable on a bank pick.
  const endDate = (label: string, none: string, min: string) => (
    <Fact label={label}>
      <InlineDate
        kind={kind}
        ariaLabel={label}
        value={draft.endsOn}
        placeholder={none}
        min={min}
        yearsAhead={30}
        format={withYear}
        onChange={(endsOn) => onChange({ endsOn })}
      />
    </Fact>
  );

  const cadence = () => {
    if (locked) return <Strong>{formatInterval(draft.intervalDays)}</Strong>;
    const preset = presetForDays(draft.intervalDays);
    const options = CADENCE_PRESETS.map((p) => ({ value: p.value, label: p.label }));
    if (!preset) options.push({ value: "custom", label: formatInterval(draft.intervalDays) });
    return (
      <InlineChoice
        kind={kind}
        ariaLabel="Repeats"
        value={preset?.value ?? "custom"}
        options={options}
        onChange={(value) => {
          const next = CADENCE_PRESETS.find((p) => p.value === value);
          if (next) onChange({ intervalDays: next.days });
        }}
      />
    );
  };

  const range = (unit: "days" | "months") => {
    const toValue = (days: number) => (unit === "days" ? days : monthsOf(days));
    const toDays = (value: number) => (unit === "days" ? value : Math.round(value * MONTH_DAYS));
    if (locked) return <Strong>{toValue(draft.rangeMin)} to {toValue(draft.rangeMax)} {unit}</Strong>;
    return (
      <>
        <InlineNumber kind={kind} ariaLabel={`Shortest, in ${unit}`} value={toValue(draft.rangeMin)} onChange={(v) => onChange({ rangeMin: toDays(v), rangeMax: Math.max(draft.rangeMax, toDays(v) + 1) })} />
        to
        <InlineNumber kind={kind} ariaLabel={`Longest, in ${unit}`} value={toValue(draft.rangeMax)} onChange={(v) => onChange({ rangeMax: Math.max(toDays(v), draft.rangeMin + 1) })} />
        {unit}
      </>
    );
  };

  let headline: React.ReactNode;
  let facts: React.ReactNode;
  switch (kind) {
    case "subscription":
      headline = (
        <>
          {amount != null && <Strong>{formatPrice(amount, currency)}</Strong>}
          {cadence()}
        </>
      );
      facts = (
        <>
          <Fact label="Next renewal">{date("Next renewal")}</Fact>
          {endDate("Ends", "never", draft.date)}
        </>
      );
      break;
    case "obligation":
      headline = (
        <>
          Due {date("Due date")}
          <span className="text-callout font-normal text-muted-foreground">{relativeLabel(draft.date)}</span>
        </>
      );
      facts = (
        <>
          <Fact label="Repeats">{cadence()}</Fact>
          {endDate("Last payment", "none", draft.date)}
          {/* A loan contract more often says how many payments are left. */}
          <Fact label="or">
            <InlineNumber
              kind={kind}
              ariaLabel="Payments left"
              placeholder="–"
              value={draft.endsOn ? paymentsBetween(draft.date, draft.endsOn, draft.intervalDays) : null}
              onChange={(n) => onChange({ endsOn: toISO(lastPaymentAfter(draft.date, draft.intervalDays, Math.min(n, 1200))) })}
            />
            payments
          </Fact>
        </>
      );
      break;
    case "consumable":
      headline = <>Lasts {range("days")}</>;
      facts = (
        <>
          <Fact label="Last bought">{date("Last bought")}</Fact>
          <Fact label="Restock around">
            <Strong>{around}</Strong>
          </Fact>
          {endDate("Buying until", "no end", draft.date)}
        </>
      );
      break;
    case "durable":
      headline = <>Replace every {range("months")}</>;
      facts = (
        <>
          <Fact label="Last replaced">{date("Last replaced")}</Fact>
          <Fact label="Next around">
            <Strong>{around}</Strong>
          </Fact>
        </>
      );
      break;
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1 text-title3 font-medium tracking-tight text-foreground">{headline}</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">{facts}</div>
    </div>
  );
}
