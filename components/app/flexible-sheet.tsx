"use client";

import { useState } from "react";
import { History } from "lucide-react";
import { AnimatedNumber } from "./animated-number";
import { CushionEditor } from "./cushion-editor";
import { FlexibleBar } from "./flexible-bar";
import { EarlyPayQuestion, PaydayMovedNote } from "./flexible-pay-notes";
import { type FlexibleRowKey, FlexibleSumList } from "./flexible-sum-list";
import { SectionValue, SheetSection } from "./sheet-section";
import { DetailSheet } from "@/components/app/detail-sheet";
import { SheetToolbar, useScrolled } from "@/components/app/sheet-toolbar";
import { Button } from "@/components/ui/button";
import type { Account } from "@/lib/accounts-api";
import type { FlexibleSummary } from "@/lib/bank-api";
import { formatPrice, shortDate } from "@/lib/domain";
import { FLEXIBLE_READY_COLOR, flexibleSum, type FlexibleSum } from "@/lib/flexible-sum";
import type { Wish } from "@/lib/wishes-api";

export function FlexibleSheet({
  open,
  flexible,
  currency,
  accounts,
  wishes,
  onClose,
  onCushionSaved,
  onPayAnswered,
  onEditPayday,
}: {
  open: boolean;
  flexible: FlexibleSummary;
  currency: string;
  accounts: Account[];
  wishes: Wish[];
  onClose: () => void;
  onCushionSaved: () => Promise<void> | void;
  onPayAnswered: () => Promise<void> | void;
  onEditPayday: () => void;
}) {
  const { scrolled, onScroll } = useScrolled();
  const [openRow, setOpenRow] = useState<FlexibleRowKey | null>(null);
  const toggle = (row: FlexibleRowKey) => setOpenRow(openRow === row ? null : row);
  const sum = flexibleSum(flexible);

  return (
    <DetailSheet open={open} onOpenChange={(open) => !open && onClose()} title="Flexible">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto" onScroll={onScroll}>
        <SheetToolbar
          scrolled={scrolled}
          onClose={onClose}
          leading={<span className="pl-2 text-footnote text-muted-foreground">Flexible</span>}
        />
        <div className="mx-auto flex w-full max-w-xl flex-col gap-8 px-5 pb-8 pt-2 md:px-8">
          <div className="flex flex-col gap-5">
            <Ready flexible={flexible} sum={sum} currency={currency} />
            {flexible.early_pay && (
              <EarlyPayQuestion earlyPay={flexible.early_pay} currency={currency} onAnswered={onPayAnswered} />
            )}
            <div className="flex flex-col gap-3">
              <FlexibleBar
                sum={sum}
                focused={openRow === "balance" ? null : openRow}
                onPick={(part) => part !== "cushion" && toggle(part)}
                className="h-5"
              />
              <FlexibleSumList
                sum={sum}
                open={openRow}
                onToggle={toggle}
                flexible={flexible}
                currency={currency}
                accounts={accounts}
                wishes={wishes}
              />
            </div>
          </div>
          <NextPay flexible={flexible} currency={currency} onEditPayday={onEditPayday} />
          <CushionEditor flexible={flexible} currency={currency} onSaved={onCushionSaved} />
          {flexible.monthly_change !== null && <Growth change={parseFloat(flexible.monthly_change)} currency={currency} />}
        </div>
      </div>
    </DetailSheet>
  );
}

function Ready({ flexible, sum, currency }: { flexible: FlexibleSummary; sum: FlexibleSum; currency: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-footnote font-medium text-muted-foreground">Ready to move</span>
      <span className="text-display font-semibold tracking-tight tabular-nums text-foreground">
        <AnimatedNumber value={sum.ready} currency={currency} delay={0.15} />
      </span>
      <p className="text-footnote text-muted-foreground">
        {sum.short > 0 ? (
          <>
            <span className="font-medium text-destructive">{formatPrice(sum.short, currency)} short</span> of covering
            everything by {shortDate(flexible.low_date)}
          </>
        ) : flexible.next_pay ? (
          `Safe to move before your next pay on ${shortDate(flexible.next_pay)}`
        ) : (
          "Safe to move over the next few weeks"
        )}
      </p>
      {flexible.stale_since && (
        <p className="mt-2 flex items-center gap-1.5 text-footnote text-warning">
          <History className="size-3.5" aria-hidden />
          From your last bank update, {shortDate(flexible.stale_since)}
        </p>
      )}
    </div>
  );
}

function NextPay({ flexible, currency, onEditPayday }: { flexible: FlexibleSummary; currency: string; onEditPayday: () => void }) {
  const later = flexible.income_due.filter((i) => i.due > flexible.low_date);
  return (
    <SheetSection
      title="Next pay"
      trailing={
        <Button size="sm" variant="outline" onClick={onEditPayday}>
          Change
        </Button>
      }
      about={
        <>
          {flexible.next_pay ? (
            <span className="font-medium text-foreground">{weekdayDate(flexible.next_pay)}</span>
          ) : (
            "None due soon"
          )}
          {later.map(
            (i) =>
              `. ${i.name} (+${formatPrice(parseFloat(i.amount), currency)}) comes ${shortDate(i.due)}, after your lowest day, so it isn't counted`,
          )}
        </>
      }
    >
      {flexible.payday_moved && <PaydayMovedNote moved={flexible.payday_moved} onEditPayday={onEditPayday} />}
    </SheetSection>
  );
}

function Growth({ change, currency }: { change: number; currency: string }) {
  const color = change > 0 ? FLEXIBLE_READY_COLOR : change < 0 ? "var(--destructive)" : "var(--muted-foreground)";
  const size = formatPrice(Math.abs(change), currency);
  return (
    <SheetSection
      title="Growth"
      trailing={<SectionValue color={color}>{change === 0 ? "None right now" : `${change > 0 ? "+" : "−"}${size} a month`}</SectionValue>}
      about={
        change === 0
          ? "What you have left before payday is about the same as a month ago."
          : change > 0
            ? `What you have left before payday is ${size} higher than a month ago, so what's ready should keep rising.`
            : `What you have left before payday is ${size} lower than a month ago.`
      }
    />
  );
}

function weekdayDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}
