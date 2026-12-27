"use client";

import type { RuleEdit } from "@/lib/items-api";
import { Select } from "@/components/ui/select";
import { useEffect, useState } from "react";
import {
  type Item,
  type PlanningVisibility,
  dueStatus,
  formatPrice,
  hasStockRange,
  isBankFed,
  isStockType,
  openEnding,
  usesQuantityStock,
  withYear,
} from "@/lib/domain";
import {
  type IntervalUnit,
  bestUnit,
  daysToUnit,
  formatIntervalRange,
  presetForDays,
  unitToDays,
} from "@/lib/interval";
import { MAX_STOCK_COUNT, cadenceOptionsFor } from "@/lib/items-api";
import { saveWithFeedback, useSerialSave } from "@/lib/save";
import { useCurrencyOptions } from "@/lib/use-currency-options";
import { ChevronDown, ChevronsUpDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { numericInput } from "@/lib/numeric-input";
import { cn } from "@/lib/utils";
import { AutosaveText } from "./autosave-field";
import { DateField } from "./date-field";
import { DurationRangeInput } from "./duration-input";
import { ItemBankSection } from "./item-bank-section";
import { type EditPayload, buildEditPayload } from "./item-edit-payload";
import { DetailSection } from "./detail-layout";

// Everything about the item you can change, as one quiet list of
// label/value rows. The value is the control.
export function ItemDetails({
  item,
  onEdit,
  onAdjustStockCount,
  onLinkBank,
  onUnfollow,
  onUpdateRule,
}: {
  item: Item;
  onEdit: (input: EditPayload) => Promise<void>;
  onAdjustStockCount: (count: number) => Promise<void>;
  onLinkBank: () => void;
  onUnfollow: (ruleId: string) => void;
  onUpdateRule: (ruleId: string, edit: RuleEdit) => Promise<void>;
}) {
  const stock = hasStockRange(item);
  const active = item.lifecycle === "active";

  return (
    <DetailSection title="Details">
      <div className="flex flex-col text-callout">
        {!isStockType(item) && active && (
          <Row label="Repeats">
            <CadenceField item={item} onSave={(intervalDays) => onEdit(buildEditPayload(item, { intervalDays }))} />
            {isBankFed(item) && !item.intervalSet && <Faint>from your bank&apos;s charges</Faint>}
          </Row>
        )}
        <NextRow item={item} onEdit={onEdit} />
        {stock && (
          <Row label="Each one lasts">
            <StockRangeField item={item} onEdit={onEdit} />
          </Row>
        )}
        {stock && (
          <Row label={usesQuantityStock(item) ? "In stock" : "Spares"}>
            <AutosaveText
              value={String(item.stockCount)}
              numeric="integer"
              parse={(raw) => {
                const count = parseInt(raw, 10);
                return Number.isNaN(count) || count < 0 || count > MAX_STOCK_COUNT ? null : String(count);
              }}
              onSave={(count) => onAdjustStockCount(Number(count))}
              ariaLabel={usesQuantityStock(item) ? "In stock" : "Spares"}
              appearance="plain"
              className="tabular-nums"
            />
          </Row>
        )}
        {!isBankFed(item) && (
          <Row label="Currency">
            <CurrencyField item={item} onEdit={onEdit} />
          </Row>
        )}
        <Row label="Paid from">
          <ItemBankSection item={item} onAdd={onLinkBank} onUnfollow={onUnfollow} onUpdateRule={onUpdateRule} />
        </Row>
        <Row label="Show on Calendar">
          <Select
            ariaLabel="Show on Calendar"
            appearance="plain"
            value={item.planningVisibility}
            options={[
              { value: "auto", label: "Automatically" },
              { value: "always", label: "Always" },
              { value: "never", label: "Never" },
            ]}
            onChange={(next) =>
              saveWithFeedback(() => onEdit(buildEditPayload(item, { planningVisibility: next as PlanningVisibility })))
            }
          />
        </Row>
      </div>
    </DetailSection>
  );
}

// What comes next: the expected payment, or the end once nothing more is
// due. Stock items have no fixed next date.
function NextRow({ item, onEdit }: { item: Item; onEdit: (input: EditPayload) => Promise<void> }) {
  const ending = openEnding(item);
  if (ending && (item.lifecycle === "ending" || item.lifecycle === "ended")) {
    return (
      <Row label={item.lifecycle === "ending" ? "Ends" : "Ended"}>
        <span>{withYear(ending.endsOn)}</span>
        <Faint>nothing after</Faint>
      </Row>
    );
  }
  if (hasStockRange(item) || !item.predictedNext) return null;
  const overdue = dueStatus(item)?.tone === "overdue";
  // Counted from the last payment once there is one.
  const editable = item.lifecycle === "active" && item.lastLogged === null && !isBankFed(item);
  return (
    <Row label={overdue ? "Overdue since" : "Next payment"}>
      {editable ? (
        <DateField
          appearance="bare"
          ariaLabel="Next payment"
          value={item.predictedNext}
          yearsAhead={10}
          format={(iso) => (
            <>
              {withYear(iso)}
              <ChevronDown className="size-3 text-faint" aria-hidden />
            </>
          )}
          onChange={(anchorDate) =>
            anchorDate && anchorDate !== item.predictedNext && saveWithFeedback(() => onEdit(buildEditPayload(item, { anchorDate })))
          }
          className={cn(plainTrigger, overdue && "text-destructive")}
        />
      ) : (
        <span className={cn(overdue && "text-destructive")}>{withYear(item.predictedNext)}</span>
      )}
      {item.price != null && <Faint>{formatPrice(item.price, item.currency)}</Faint>}
      {item.predictionConfidence === "estimated" && <Faint>estimated</Faint>}
    </Row>
  );
}

// A followed item is priced in its charges' currency, so only a manual one
// changes; its price converts at today's rate.
function CurrencyField({ item, onEdit }: { item: Item; onEdit: (input: EditPayload) => Promise<void> }) {
  const options = useCurrencyOptions(item.currency);
  return (
    <Select
      searchable
      appearance="plain"
      options={options}
      value={item.currency}
      onChange={(currency) => currency !== item.currency && saveWithFeedback(() => onEdit(buildEditPayload(item, { currency })))}
      searchPlaceholder="Search currencies"
      ariaLabel="Currency"
    />
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-11 grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-3 border-t border-border/60 py-1.5 first:border-t-0">
      <span className="text-muted-foreground">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-foreground">{children}</div>
    </div>
  );
}

function Faint({ children }: { children: React.ReactNode }) {
  return <span className="text-footnote text-faint">{children}</span>;
}

// A value that opens its editor, looking like the text around it.
const plainTrigger =
  "-mx-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-foreground transition-colors hover:bg-raised focus:outline-none focus-visible:bg-raised aria-expanded:bg-raised";

const CUSTOM = "custom";
const UNIT_OPTIONS: { value: IntervalUnit; label: string }[] = [
  { value: "days", label: "Days" },
  { value: "weeks", label: "Weeks" },
  { value: "months", label: "Months" },
];

// The common cadences in one menu; Custom reveals "every [n] [unit]".
function CadenceField({ item, onSave }: { item: Item; onSave: (intervalDays: number) => Promise<void> }) {
  const options = cadenceOptionsFor(item.type);
  const preset = options.find((o) => o.value === presetForDays(item.avgIntervalDays)?.value);
  const [custom, setCustom] = useState(!preset);
  const { queue } = useSerialSave(onSave);

  return (
    <>
      <Select
        ariaLabel="Repeats"
        appearance="plain"
        value={custom || !preset ? CUSTOM : preset.value}
        options={[...options.map(({ value, label }) => ({ value, label })), { value: CUSTOM, label: "Custom…" }]}
        onChange={(next) => {
          if (next === CUSTOM) return setCustom(true);
          setCustom(false);
          const days = options.find((o) => o.value === next)?.days;
          if (days && days !== item.avgIntervalDays) queue(days);
        }}
      />
      {custom && <CustomInterval days={item.avgIntervalDays} onChange={queue} />}
    </>
  );
}

function CustomInterval({ days, onChange }: { days: number; onChange: (days: number) => void }) {
  const [unit, setUnit] = useState<IntervalUnit>(() => bestUnit(days));
  const [count, setCount] = useState(() => String(Math.round(daysToUnit(days, unit))));

  const commit = (nextCount: string, nextUnit: IntervalUnit) => {
    const n = parseInt(nextCount, 10);
    if (Number.isNaN(n) || n <= 0) return setCount(String(Math.round(daysToUnit(days, nextUnit))));
    const next = unitToDays(n, nextUnit);
    if (next !== days) onChange(next);
  };

  return (
    <span className="flex items-center gap-1.5">
      <span className="text-muted-foreground">every</span>
      <Input
        aria-label="How many"
        value={count}
        {...numericInput("integer", setCount)}
        onBlur={() => commit(count, unit)}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="h-7 w-12 px-1 text-center tabular-nums"
      />
      <Select
        ariaLabel="Unit"
        appearance="plain"
        value={unit}
        options={UNIT_OPTIONS}
        onChange={(next) => {
          setUnit(next as IntervalUnit);
          commit(count, next as IntervalUnit);
        }}
      />
    </span>
  );
}

// Reads as the range ("18–26 days"); the editor opens in a popover and
// saves both ends together when it closes.
function StockRangeField({ item, onEdit }: { item: Item; onEdit: (input: EditPayload) => Promise<void> }) {
  const savedMin = String(item.intervalMinDays ?? item.avgIntervalDays);
  const savedMax = String(item.intervalMaxDays ?? item.avgIntervalDays);
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState({ min: savedMin, max: savedMax });
  const { queue } = useSerialSave((next: { intervalMinDays: number; intervalMaxDays: number }) =>
    onEdit(buildEditPayload(item, next)),
  );

  useEffect(() => {
    if (!open) setRange({ min: savedMin, max: savedMax });
  }, [open, savedMin, savedMax]);

  function commit() {
    const min = parseInt(range.min, 10);
    const max = parseInt(range.max, 10);
    if (Number.isNaN(min) || Number.isNaN(max) || min <= 0 || max < min) return;
    if (range.min !== savedMin || range.max !== savedMax) queue({ intervalMinDays: min, intervalMaxDays: max });
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) commit();
        setOpen(next);
      }}
    >
      <PopoverTrigger className={plainTrigger}>
        {formatIntervalRange(Number(savedMin), Number(savedMax))}
        <ChevronsUpDown className="size-3 text-faint" aria-hidden />
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3">
        <DurationRangeInput
          min={range.min}
          max={range.max}
          onChange={setRange}
          minLabel="Shortest it lasts"
          maxLabel="Longest it lasts"
        />
      </PopoverContent>
    </Popover>
  );
}
