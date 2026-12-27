"use client";

import { AnimatePresence, motion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { formatPrice, shortDate } from "@/lib/domain";
import { byLow, FLEXIBLE_PART_COLOR, FLEXIBLE_READY_COLOR, type FlexiblePart, type FlexiblePartKey, type FlexibleSum } from "@/lib/flexible-sum";
import { cn } from "@/lib/utils";
import {
  BalanceDetails,
  BillsDetails,
  EverydayDetails,
  type FlexibleDetailsProps,
  MarginDetails,
  taken,
  WishesDetails,
} from "./flexible-details";

export type FlexibleRowKey = FlexiblePartKey | "balance";

const LABEL: Record<FlexiblePartKey, string> = {
  bills: "Bills",
  everyday: "Everyday spending",
  margin: "Room for busier days",
  cushion: "Safety cushion",
  wishes: "Set aside for wishes",
};

// The cushion has its own section in the sheet, so its row has nothing to open.
const DETAILS: Partial<Record<FlexiblePartKey, React.ComponentType<FlexibleDetailsProps>>> = {
  bills: BillsDetails,
  everyday: EverydayDetails,
  margin: MarginDetails,
  wishes: WishesDetails,
};

// From what you have to what's ready, one line each. Lines with more to say
// open in place.
export function FlexibleSumList({
  sum,
  open,
  onToggle,
  ...details
}: FlexibleDetailsProps & { sum: FlexibleSum; open: FlexibleRowKey | null; onToggle: (row: FlexibleRowKey) => void }) {
  const { flexible, currency } = details;
  const partRow = ({ key, amount }: FlexiblePart) => {
    const Details = DETAILS[key];
    return (
      <Row
        key={key}
        label={LABEL[key]}
        note={partNote(key, details)}
        value={taken(amount, currency)}
        color={FLEXIBLE_PART_COLOR[key]}
        open={open === key}
        onToggle={Details && (() => onToggle(key))}
      >
        {Details && <Details {...details} />}
      </Row>
    );
  };

  return (
    <div className="flex flex-col">
      <Row label="You have" value={formatPrice(sum.have, currency)} strong open={open === "balance"} onToggle={() => onToggle("balance")}>
        <BalanceDetails {...details} />
      </Row>
      {sum.parts.filter((part) => part.beforeLow).map(partRow)}
      <Row label={`Left on ${shortDate(flexible.low_date)}`} value={formatPrice(parseFloat(flexible.projected_low), currency)} strong divided />
      {sum.parts.filter((part) => !part.beforeLow).map(partRow)}
      <Row label="Ready to move" value={formatPrice(sum.ready, currency)} color={FLEXIBLE_READY_COLOR} strong divided />
    </div>
  );
}

function partNote(key: FlexiblePartKey, { flexible }: FlexibleDetailsProps): string | undefined {
  if (key === "bills") return `${byLow(flexible, flexible.bills_due).length} due`;
  if (key === "everyday") return flexible.low_days === 1 ? "1 day" : `${flexible.low_days} days`;
}

function Row({
  label,
  note,
  value,
  color,
  strong = false,
  divided = false,
  open = false,
  onToggle,
  children,
}: {
  label: string;
  note?: string;
  value: string;
  color?: string;
  strong?: boolean;
  // A result: a hairline separates it from what led to it.
  divided?: boolean;
  open?: boolean;
  onToggle?: () => void;
  children?: React.ReactNode;
}) {
  const line = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        {color && <span className="size-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: color }} aria-hidden />}
        <span className="truncate text-foreground">{label}</span>
        {note && <span className="shrink-0 text-footnote text-muted-foreground">{note}</span>}
        {onToggle && (
          <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} aria-hidden />
        )}
      </span>
      <span className="shrink-0 tabular-nums text-foreground">{value}</span>
    </>
  );
  const look = cn("flex min-h-10 items-center justify-between gap-3 text-left text-callout", strong && "font-semibold");

  return (
    <div className={cn(divided && "mt-1 border-t border-border pt-1")}>
      {onToggle ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className={cn(look, "-mx-2 w-[calc(100%+1rem)] rounded-lg px-2 transition-colors hover:bg-raised")}
        >
          {line}
        </button>
      ) : (
        <div className={look}>{line}</div>
      )}
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            className="overflow-hidden"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className={cn("flex flex-col gap-1.5 pt-0.5 pb-3 text-footnote", color && "pl-4.5")}>{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
