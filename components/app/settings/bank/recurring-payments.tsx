"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Loader2, X } from "lucide-react";
import { useAppState } from "@/lib/app-state";
import type { PaymentSeries } from "@/lib/bank-api";
import { formatPrice, shortDate } from "@/lib/domain";
import { EDITABLE_CATEGORIES } from "@/lib/expense-categories";
import { usePaymentSeriesSuggestions } from "@/lib/use-payment-series-suggestions";
import { cn } from "@/lib/utils";
import { FieldSelect } from "@/components/app/autosave-field";
import { DetailSheet } from "@/components/app/detail-sheet";
import { SheetToolbar, useScrolled } from "@/components/app/sheet-toolbar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { SettingsSection } from "../settings-list";

const SUGGESTIONS_SHOWN = 3;

type Feed = ReturnType<typeof usePaymentSeriesSuggestions>;

// untitled: the surrounding page already names it (the setup wizard). empty
// is shown when nothing was noticed; without it the section disappears.
export function RecurringPaymentsSection({ untitled, empty }: { untitled?: boolean; empty?: React.ReactNode } = {}) {
  const { bankSyncCount } = useAppState();
  const title = untitled ? undefined : "Recurring payments we noticed";
  const feed = usePaymentSeriesSuggestions(bankSyncCount);
  const [allOpen, setAllOpen] = useState(false);
  const [categorizing, setCategorizing] = useState<PaymentSeries | null>(null);
  const [showDismissed, setShowDismissed] = useState(false);

  if (feed.loading) {
    return (
      <SettingsSection title={title}>
        <Skeleton className="h-16 w-full" />
      </SettingsSection>
    );
  }
  if (feed.suggestions.length === 0 && feed.dismissed.length === 0) return empty ?? null;

  // Both continue in their own window, so the all-suggestions sheet steps aside.
  const rows = (list: PaymentSeries[]) =>
    list.map((s) => (
      <SeriesRow
        key={s.id}
        series={s}
        feed={feed}
        onTrack={() => {
          setAllOpen(false);
          feed.track(s.id);
        }}
        onCategorize={() => {
          setAllOpen(false);
          setCategorizing(s);
        }}
      />
    ));

  return (
    <>
      <SettingsSection
        title={title}
        description={untitled ? undefined : "Track one as an item, or just give its transactions a name and category."}
        action={
          feed.suggestions.length > 1 && (
            <Button variant="ghost" size="sm" onClick={feed.dismissAll}>
              Dismiss all
            </Button>
          )
        }
      >
        {feed.suggestions.length === 0 && (
          <p className="text-footnote text-muted-foreground">Nothing new right now.</p>
        )}
        {rows(feed.suggestions.slice(0, SUGGESTIONS_SHOWN))}
        {feed.suggestions.length > SUGGESTIONS_SHOWN && (
          <button
            type="button"
            onClick={() => setAllOpen(true)}
            className="flex w-full items-center justify-between gap-2 text-footnote text-accent outline-none transition-colors hover:bg-raised focus-visible:bg-raised"
          >
            Show all {feed.suggestions.length}
            <ChevronRight className="size-4 text-faint" aria-hidden />
          </button>
        )}
        {feed.dismissed.length > 0 && (
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={() => setShowDismissed((v) => !v)}
              aria-expanded={showDismissed}
              className="flex items-center gap-1 self-start text-caption text-muted-foreground transition-colors hover:text-foreground"
            >
              <ChevronDown className={cn("size-3.5 transition-transform", !showDismissed && "-rotate-90")} />
              {feed.dismissed.length} dismissed
            </button>
            {showDismissed &&
              feed.dismissed.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-4">
                  <SeriesSummary series={s} muted />
                  <Button size="sm" variant="ghost" onClick={() => feed.restore(s.id)} disabled={feed.busyId === s.id}>
                    Restore
                  </Button>
                </div>
              ))}
          </div>
        )}
      </SettingsSection>

      <AllSuggestionsSheet open={allOpen} onOpenChange={setAllOpen} count={feed.suggestions.length}>
        {rows(feed.suggestions)}
      </AllSuggestionsSheet>
      <CategorizeDialog series={categorizing} feed={feed} onClose={() => setCategorizing(null)} />
    </>
  );
}

function SeriesRow({
  series,
  feed,
  onTrack,
  onCategorize,
}: {
  series: PaymentSeries;
  feed: Feed;
  onTrack: () => void;
  onCategorize: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <SeriesSummary series={series} />
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={`Dismiss ${series.displayName}`}
          onClick={() => feed.dismiss(series.id)}
          disabled={feed.busyId === series.id}
          className="-mr-1.5 -mt-1 shrink-0 text-muted-foreground"
        >
          <X />
        </Button>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" className="pointer-coarse:flex-1" onClick={onTrack}>
          Track as item
        </Button>
        <Button size="sm" variant="outline" className="pointer-coarse:flex-1" onClick={onCategorize}>
          Categorize
        </Button>
      </div>
    </div>
  );
}

function SeriesSummary({ series, muted }: { series: PaymentSeries; muted?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className={cn("truncate text-footnote font-medium", muted ? "text-muted-foreground" : "text-foreground")}>
        {series.displayName}
      </span>
      <span className="text-caption tabular-nums text-muted-foreground">
        {series.amountVaries ? "~" : ""}
        {formatPrice(series.amountMean, series.currency)} · {series.occurrenceCount}× · {shortDate(series.firstSeen)} –{" "}
        {shortDate(series.lastSeen)}
      </span>
    </div>
  );
}

function AllSuggestionsSheet({
  open,
  onOpenChange,
  count,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  count: number;
  children: React.ReactNode;
}) {
  const { scrolled, onScroll } = useScrolled();
  return (
    <DetailSheet open={open} onOpenChange={onOpenChange} title="Recurring payments we noticed">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" onScroll={onScroll}>
        <SheetToolbar
          scrolled={scrolled}
          onClose={() => onOpenChange(false)}
          leading={<span className="pl-2 text-footnote text-muted-foreground">{count} recurring payments</span>}
        />
        <div className="flex flex-col divide-y divide-border/60 px-5 pb-8 *:py-4 md:px-8">{children}</div>
      </div>
    </DetailSheet>
  );
}

// Names a series and gives every one of its transactions a category, past
// and future. A drawer on phones (Dialog switches by width).
function CategorizeDialog({ series, feed, onClose }: { series: PaymentSeries | null; feed: Feed; onClose: () => void }) {
  return (
    <Dialog open={series !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {series && <CategorizeForm key={series.id} series={series} feed={feed} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function CategorizeForm({ series, feed, onDone }: { series: PaymentSeries; feed: Feed; onDone: () => void }) {
  const [name, setName] = useState(series.displayName);
  const [category, setCategory] = useState(
    EDITABLE_CATEGORIES.includes(series.category as (typeof EDITABLE_CATEGORIES)[number]) ? series.category : "",
  );
  const busy = feed.busyId === series.id;

  return (
    <form
      className="flex flex-col"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await feed.categorize(series.id, { category, cleanName: name.trim() || undefined })) onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>Categorize</DialogTitle>
        <DialogClose>
          <X className="size-4" />
        </DialogClose>
      </DialogHeader>
      <DialogBody>
        <SeriesSummary series={series} />
        <label className="flex flex-col gap-1.5 text-caption text-muted-foreground">
          Name
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rent" />
        </label>
        <label className="flex flex-col gap-1.5 text-caption text-muted-foreground">
          Category
          <FieldSelect
            className="w-full"
            value={category}
            placeholder="Choose a category"
            options={EDITABLE_CATEGORIES.map((c) => ({ value: c, label: c }))}
            onChange={setCategory}
          />
        </label>
        <p className="text-caption text-muted-foreground">
          Applies to all {series.occurrenceCount} payments, and to future ones.
        </p>
      </DialogBody>
      <Button type="submit" className="mt-5 pointer-fine:self-end" disabled={busy || !category}>
        {busy && <Loader2 className="animate-spin" />}
        Apply to all
      </Button>
    </form>
  );
}
