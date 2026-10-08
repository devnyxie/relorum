"use client";

import { addDays, fromISO, relativeLabel, shortDate, toISO } from "@/lib/domain";
import { CADENCE_PRESETS, formatInterval, presetForDays } from "@/lib/interval";
import { InlineChoice, InlineDate, InlineNumber } from "./inline-controls";
import { money, yearlyCost, type SketchDraft } from "./sketch-domain";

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

// What the item says about itself, in the words that kind is thought about in. Values
// you can change are tappable right here; when the bank decides them they are plain text.
export function KindReadout({
  draft,
  onChange,
  locked,
  prompt,
  trailing,
}: {
  draft: SketchDraft;
  onChange: (patch: Partial<SketchDraft>) => void;
  locked: boolean;
  // Shown instead of the values while there is nothing to read yet.
  prompt?: string;
  trailing?: React.ReactNode;
}) {
  const { kind } = draft;
  const yearly = yearlyCost(draft);
  const midpoint = Math.round((draft.rangeMin + draft.rangeMax) / 2);
  const around = shortDate(toISO(addDays(fromISO(draft.date), midpoint)));

  const date = (label: string) =>
    locked ? <Strong>{shortDate(draft.date)}</Strong> : <InlineDate kind={kind} ariaLabel={label} value={draft.date} onChange={(date) => onChange({ date })} />;

  const cadence = () => {
    const preset = presetForDays(draft.intervalDays);
    const options = CADENCE_PRESETS.map((p) => ({ value: p.value, label: p.label }));
    if (!preset) options.push({ value: "custom", label: formatInterval(draft.intervalDays) });
    return locked ? (
      <Strong>{formatInterval(draft.intervalDays)}</Strong>
    ) : (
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

  const cost = yearly != null && (
    <Fact label="About">
      <Strong>{money(yearly)}</Strong> a year
    </Fact>
  );

  let headline: React.ReactNode;
  let facts: React.ReactNode;
  switch (kind) {
    case "subscription":
      headline = (
        <>
          {draft.amount && <Strong>{money(Number(draft.amount))}</Strong>}
          {cadence()}
        </>
      );
      facts = (
        <>
          <Fact label="Next renewal">{date("Next renewal")}</Fact>
          {cost}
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
          {cost}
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
          {cost}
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
          {cost}
        </>
      );
      break;
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1 text-title3 font-medium tracking-tight text-foreground">{prompt ?? headline}</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
        {prompt ? <span className="text-footnote text-muted-foreground">The dates fill in from your bank.</span> : facts}
        {trailing && <span className="ml-auto">{trailing}</span>}
      </div>
    </div>
  );
}
