"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { shortDate, toISO, addDays, fromISO } from "@/lib/domain";
import { formatInterval } from "@/lib/interval";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { KIND_COPY, KIND_ORDER, money, yearlyCost, type SketchDraft } from "./sketch-domain";
import { AmountInput } from "./sketch-fields";
import { TimelineTrack } from "./timeline-track";
import { saveSketch, useSketchDraft, type ConceptProps } from "./use-sketch-draft";

const KIND_OPTIONS = KIND_ORDER.map((value) => ({ value, label: KIND_COPY[value].title }));

function summary(draft: SketchDraft): string {
  const yearly = yearlyCost(draft);
  const cost = yearly == null ? "" : ` About ${money(yearly)} a year.`;
  if (KIND_COPY[draft.kind].shape === "cadence") {
    return `${KIND_COPY[draft.kind].dateLabel} ${shortDate(draft.date)}, then ${formatInterval(draft.intervalDays).toLowerCase()}.${cost}`;
  }
  const from = shortDate(toISO(addDays(fromISO(draft.date), draft.rangeMin)));
  const to = shortDate(toISO(addDays(fromISO(draft.date), draft.rangeMax)));
  return `Likely needed between ${from} and ${to}.${cost}`;
}

export function ConceptTimelineCanvas({ open, onOpenChange }: ConceptProps) {
  const { draft, patch, setKind, reset, ready } = useSketchDraft();

  useEffect(() => {
    if (open) reset();
  }, [open, reset]);

  const save = () => {
    saveSketch("Timeline canvas", draft);
    onOpenChange(false);
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle swipeDirection="down">
      <DrawerContent>
        <DrawerTitle className="sr-only">Add item</DrawerTitle>
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 overflow-y-auto px-5 pt-3 pb-[calc(1.25rem+var(--safe-area-bottom))] md:px-8">
          <div className="flex items-start gap-4">
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <Input
                aria-label="Name"
                placeholder="Name it"
                autoFocus
                value={draft.name}
                onChange={(e) => patch({ name: e.target.value })}
                className="h-auto rounded-none border-0 bg-transparent px-0 py-1 text-display font-semibold tracking-tight focus-visible:ring-0 md:text-display dark:bg-transparent"
              />
              <div className="w-44">
                <AmountInput value={draft.amount} onChange={(amount) => patch({ amount })} />
              </div>
            </div>
            <Button variant="ghost" size="icon" aria-label="Close" onClick={() => onOpenChange(false)}>
              <X className="size-4" />
            </Button>
          </div>

          <SegmentedControl ariaLabel="Type" value={draft.kind} options={KIND_OPTIONS} onChange={setKind} />

          <div className="flex flex-col gap-1">
            <p className="text-callout text-foreground">Drag the handles to set the dates</p>
            <p className="text-footnote text-muted-foreground">The next twelve months update as you move them.</p>
          </div>

          <TimelineTrack draft={draft} onChange={patch} />

          <p className="text-callout text-muted-foreground">{summary(draft)}</p>

          <Button size="lg" className="h-11 bg-accent text-accent-foreground hover:bg-accent/90 active:scale-[0.98]" disabled={!ready} onClick={save}>
            Add item
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
