"use client";

import { DetailSheet } from "@/components/app/detail-sheet";
import { SheetToolbar, useScrolled } from "@/components/app/sheet-toolbar";
import { IncomeList } from "./income/income-list";

// Where Flexible gets its payday. The same list lives in Settings › Income;
// this opens it from the card, where the question comes up.
export function FlexibleSetupSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { scrolled, onScroll } = useScrolled();
  return (
    <DetailSheet open={open} onOpenChange={(next) => !next && onClose()} title="Your payday">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto" onScroll={onScroll}>
        <SheetToolbar
          scrolled={scrolled}
          onClose={onClose}
          leading={<span className="pl-2 text-footnote text-muted-foreground">Your payday</span>}
        />
        <div className="mx-auto flex w-full max-w-xl flex-col gap-6 px-5 pb-8 pt-4 md:px-8">
          <p className="text-footnote leading-relaxed text-muted-foreground">
            Flexible shows what you can move to savings without running short before your next pay. It only needs to
            know when that is.
          </p>
          <IncomeList />
        </div>
      </div>
    </DetailSheet>
  );
}
