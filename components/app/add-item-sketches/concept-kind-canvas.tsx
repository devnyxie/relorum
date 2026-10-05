"use client";

import { LayoutGroup, motion } from "motion/react";
import { Landmark, X } from "lucide-react";
import { addDays, fromISO, relativeLabel, shortDate, toISO } from "@/lib/domain";
import { formatInterval } from "@/lib/interval";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { BankBindingPicker } from "./bank-binding-picker";
import { KindInstrument } from "./kind-instruments";
import { KIND_COPY, KIND_ORDER, bindingHistory, money, yearlyCost, type SketchDraft } from "./sketch-domain";
import { AmountInput, KindGlyph, kindTint } from "./sketch-fields";
import { TimelineTrack, kindDomain } from "./timeline-track";
import { SOURCE_OPTIONS, useKindFlow } from "./use-kind-flow";
import { type ConceptProps } from "./use-sketch-draft";

const morph = { type: "spring", bounce: 0, duration: 0.45 } as const;

const months = (days: number) => Math.max(1, Math.round(days / 30.4));

// The big line under the name: each kind states its result the way that kind is thought about.
function readout(draft: SketchDraft): { headline: string; sub: string } {
  const yearly = yearlyCost(draft);
  const cost = yearly == null ? "" : ` About ${money(yearly)} a year.`;
  const anchor = fromISO(draft.date);
  const midpoint = Math.round((draft.rangeMin + draft.rangeMax) / 2);
  const around = shortDate(toISO(addDays(anchor, midpoint)));
  const every = formatInterval(draft.intervalDays).toLowerCase();

  switch (draft.kind) {
    case "consumable":
      return { headline: `Lasts ${draft.rangeMin} to ${draft.rangeMax} days`, sub: `Next restock around ${around}.${cost}` };
    case "subscription":
      return {
        headline: draft.amount ? `${money(Number(draft.amount))} ${every}` : formatInterval(draft.intervalDays),
        sub: `Next renewal ${shortDate(draft.date)}.${cost}`,
      };
    case "durable":
      return { headline: `Replace every ${months(draft.rangeMin)} to ${months(draft.rangeMax)} months`, sub: `Next around ${around}.${cost}` };
    case "obligation":
      return { headline: `Due ${relativeLabel(draft.date) || shortDate(draft.date)}`, sub: `${shortDate(draft.date)}, then ${every}.${cost}` };
  }
}

export function ConceptKindCanvas({ open, onOpenChange }: ConceptProps) {
  const flow = useKindFlow(open);
  const { draft, patch, stage, source } = flow;
  const following = source === "bank";
  const { headline, sub } = following && !flow.bound ? { headline: "Choose what to follow", sub: "The dates fill in from your bank." } : readout(draft);

  const save = () => {
    if (flow.commit("Kind canvas")) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{stage === "form" ? "New item" : "What are you adding?"}</DialogTitle>
          <DialogClose>
            <X className="size-4" />
          </DialogClose>
        </DialogHeader>

        <LayoutGroup>
          {stage === "form" ? (
            <div className="flex flex-col gap-5">
              <motion.div
                layoutId={`tile-${draft.kind}`}
                transition={morph}
                className="flex items-center gap-3 rounded-xl p-3"
                style={{ backgroundColor: kindTint(draft.kind, 10), boxShadow: `inset 0 0 0 1px ${kindTint(draft.kind, 24)}` }}
              >
                <KindGlyph kind={draft.kind} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-callout font-medium text-foreground">{KIND_COPY[draft.kind].title}</span>
                  <span className="truncate text-caption text-muted-foreground">{KIND_COPY[draft.kind].example}</span>
                </div>
                <div className="hidden w-28 shrink-0 sm:block">
                  <KindInstrument kind={draft.kind} />
                </div>
                <Button variant="ghost" size="sm" onClick={() => flow.setStage("pick")}>
                  Change
                </Button>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...morph, delay: 0.12 }}
                className="flex min-h-0 flex-col gap-5"
              >
                <DialogBody className="gap-5">
                  <div className="flex items-start gap-4">
                    <Input
                      aria-label="Name"
                      placeholder="Name it"
                      autoFocus={!following}
                      value={draft.name}
                      onChange={(e) => patch({ name: e.target.value })}
                      onKeyDown={(e) => e.key === "Enter" && save()}
                      className="h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-1 text-display font-semibold tracking-tight focus-visible:ring-0 md:text-display dark:bg-transparent"
                    />
                    {!following && (
                      <div className="w-36 shrink-0">
                        <AmountInput value={draft.amount} onChange={(amount) => patch({ amount })} />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-0.5">
                    <p className="text-title3 font-medium tracking-tight text-foreground tabular-nums">{headline}</p>
                    <p className="text-footnote text-muted-foreground">{sub}</p>
                  </div>

                  <TimelineTrack
                    draft={draft}
                    onChange={patch}
                    domain={kindDomain(draft.kind, following)}
                    history={following ? bindingHistory(flow.binding, draft) : []}
                    locked={following}
                  />

                  <div className="flex flex-col gap-3">
                    <SegmentedControl ariaLabel="Source of the details" value={source} options={SOURCE_OPTIONS} onChange={flow.setSource} />
                    {following && (
                      <>
                        <BankBindingPicker binding={flow.binding} onChange={flow.setBinding} onPayment={flow.followPayment} />
                        <p className="flex items-start gap-2 text-footnote text-muted-foreground">
                          <Landmark className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                          Price, dates and history update themselves from your bank.
                        </p>
                      </>
                    )}
                  </div>
                </DialogBody>

                <Button size="lg" className="h-11 bg-accent text-accent-foreground hover:bg-accent/90 active:scale-[0.98]" disabled={!flow.canSave} onClick={save}>
                  Add item
                </Button>
              </motion.div>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                {KIND_ORDER.map((kind) => (
                  <motion.button
                    key={kind}
                    type="button"
                    layoutId={`tile-${kind}`}
                    transition={morph}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => flow.startWithKind(kind)}
                    className="flex h-44 flex-col items-stretch justify-between rounded-xl p-4 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50"
                    style={{ backgroundColor: kindTint(kind, 10), boxShadow: `inset 0 0 0 1px ${kindTint(kind, 24)}` }}
                  >
                    <KindGlyph kind={kind} />
                    <KindInstrument kind={kind} />
                    <span className="flex flex-col gap-0.5">
                      <span className="text-callout font-medium text-foreground">{KIND_COPY[kind].title}</span>
                      <span className="text-caption text-muted-foreground">{KIND_COPY[kind].example}</span>
                    </span>
                  </motion.button>
                ))}
              </div>
              <Button variant="ghost" size="lg" className="h-11 justify-center text-muted-foreground" onClick={flow.startFromBank}>
                <Landmark className="size-4" />
                Start from my bank instead
              </Button>
            </div>
          )}
        </LayoutGroup>
      </DialogContent>
    </Dialog>
  );
}
