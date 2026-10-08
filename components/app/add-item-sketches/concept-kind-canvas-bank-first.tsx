"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { ChartNoAxesGantt, ChevronRight, Landmark, Search, X } from "lucide-react";
import { type ItemType } from "@/lib/domain";
import { formatInterval } from "@/lib/interval";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ScheduleStrip } from "./schedule-strip";
import { MonthStrip, MonthlyImpact, PriceHistory } from "./context-graphs";
import { KindInstrumentV2 } from "./kind-instruments";
import { KindReadout } from "./kind-readout";
import {
  KIND_COPY,
  KIND_ORDER,
  SKETCH_PAYMENTS,
  bindingHistory,
  money,
  scheduleFromPayment,
  type SketchDraft,
  type SketchPayment,
} from "./sketch-domain";
import { AmountInput, KindGlyph, kindTint } from "./sketch-fields";
import { TimelineTrack, kindDomain } from "./timeline-track";
import { saveSketch, useSketchDraft, type ConceptProps } from "./use-sketch-draft";

const morph = { type: "spring", bounce: 0, duration: 0.45 } as const;
const reveal = { type: "spring", bounce: 0, duration: 0.4 } as const;
const SUGGESTED = 4;

// The payments the bank has already seen most often come first: they are the likeliest items.
const DETECTED = [...SKETCH_PAYMENTS].sort((a, b) => b.charges - a.charges);

// v2.2: v2.1 rebuilt bank-first. With a bank connected, the first screen offers the recurring
// payments it already found, and one tap fills in everything. Describing it by kind stays for the
// rest, and a manual item can still be linked later from a single row. Category and keyword
// following are left to Trackers (aggregate spend, no due date), not mixed into adding one item.
export function ConceptKindCanvasV22(props: ConceptProps) {
  return <KindCanvasBankFirst {...props} version="v2.2" preview="timeline" />;
}

// v2.3: v2.2 without the draggable timeline, a second editor for values the readout already
// edits. In its place, graphs that show what the readout can't: where the item lands among your
// other bills, how a linked payment's price has moved, and what it adds to your monthly total.
export function ConceptKindCanvasV23(props: ConceptProps) {
  return <KindCanvasBankFirst {...props} version="v2.3" preview="context" />;
}

function KindCanvasBankFirst({
  open,
  onOpenChange,
  version,
  preview,
}: ConceptProps & { version: string; preview: "timeline" | "context" }) {
  const { draft, patch, setKind, reset, ready } = useSketchDraft();
  const [stage, setStage] = useState<"pick" | "form">("pick");
  const [linked, setLinked] = useState<SketchPayment | null>(null);
  const [searching, setSearching] = useState(false);
  const [bankConnected, setBankConnected] = useState(true);
  // Dragging is precise with a mouse and fiddly on touch, where the values in the readout do the job.
  const [timeline, setTimeline] = useState(true);

  useEffect(() => {
    if (!open) return;
    reset();
    setStage("pick");
    setLinked(null);
    setSearching(false);
    setTimeline(!window.matchMedia("(pointer: coarse)").matches);
  }, [open, reset]);

  const link = (payment: SketchPayment, kind: ItemType = payment.kind) => {
    setKind(kind);
    patch({ ...scheduleFromPayment(payment), ...(draft.name.trim() ? {} : { name: payment.merchant }) });
    setLinked(payment);
    setSearching(false);
    setStage("form");
  };

  const startWithKind = (kind: ItemType) => {
    setKind(kind);
    setStage("form");
  };

  const save = () => {
    if (!ready) return;
    saveSketch(`Kind canvas ${version}`, draft, linked ? `linked to ${linked.merchant}` : undefined);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" className="max-w-2xl bg-surface">
        <DialogHeader>
          <DialogTitle>{stage === "form" ? "New item" : "What are you adding?"}</DialogTitle>
          <DialogClose>
            <X className="size-4" />
          </DialogClose>
        </DialogHeader>

        <LayoutGroup>
          {stage === "pick" ? (
            <DialogBody className="gap-6">
              {bankConnected && (
                <section className="flex flex-col gap-2">
                  <h3 className="text-caption2 font-medium uppercase tracking-widest text-faint">Found in your bank</h3>
                  {searching ? (
                    <PaymentSearch onPick={(p) => link(p)} />
                  ) : (
                    <ul className="flex flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
                      {DETECTED.slice(0, SUGGESTED).map((payment) => (
                        <DetectedRow key={payment.id} payment={payment} onPick={() => link(payment)} />
                      ))}
                      <li className="relative before:absolute before:top-0 before:right-0 before:left-15 before:h-px before:bg-border">
                        <button
                          type="button"
                          onClick={() => setSearching(true)}
                          className="flex w-full items-center gap-3 px-3 py-3 text-left text-footnote text-accent outline-none transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring/50"
                        >
                          <span className="flex size-9 items-center justify-center">
                            <Search className="size-4" aria-hidden />
                          </span>
                          Search all {DETECTED.length} payments
                        </button>
                      </li>
                    </ul>
                  )}
                </section>
              )}

              <section className="flex flex-col gap-2">
                <h3 className="text-caption2 font-medium uppercase tracking-widest text-faint">
                  {bankConnected ? "Or describe it yourself" : "What kind of thing is it?"}
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  {KIND_ORDER.map((kind) => (
                    <motion.button
                      key={kind}
                      type="button"
                      layoutId={`v22-tile-${kind}`}
                      transition={morph}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => startWithKind(kind)}
                      className={cn(
                        "flex flex-col items-stretch justify-between gap-3 rounded-xl p-4 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                        bankConnected ? "h-32" : "h-44",
                      )}
                      style={{ backgroundColor: kindTint(kind, 10), boxShadow: `inset 0 0 0 1px ${kindTint(kind, 24)}` }}
                    >
                      <KindGlyph kind={kind} />
                      {!bankConnected && <KindInstrumentV2 kind={kind} />}
                      <span className="flex flex-col gap-0.5">
                        <span className="text-callout font-medium text-foreground">{KIND_COPY[kind].title}</span>
                        <span className="text-caption text-muted-foreground">{KIND_COPY[kind].example}</span>
                      </span>
                    </motion.button>
                  ))}
                </div>
              </section>

              <button
                type="button"
                onClick={() => {
                  setBankConnected((on) => !on);
                  setSearching(false);
                }}
                className="self-center text-caption text-faint underline-offset-4 hover:text-muted-foreground hover:underline"
              >
                Sketch only: preview {bankConnected ? "without" : "with"} a connected bank
              </button>
            </DialogBody>
          ) : (
            <div className="flex min-h-0 flex-col gap-5">
              <motion.div
                layoutId={`v22-tile-${draft.kind}`}
                transition={morph}
                className="flex items-center gap-3 rounded-xl p-3"
                style={{ backgroundColor: kindTint(draft.kind, 10), boxShadow: `inset 0 0 0 1px ${kindTint(draft.kind, 24)}` }}
              >
                <KindGlyph kind={draft.kind} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-callout font-medium text-foreground">{KIND_COPY[draft.kind].title}</span>
                  <span className="truncate text-caption text-muted-foreground">{KIND_COPY[draft.kind].example}</span>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setStage("pick")}>
                  Change
                </Button>
              </motion.div>

              <DialogBody className="gap-5">
                <div className="flex items-start gap-4">
                  <Input
                    aria-label="Name"
                    placeholder="Name it"
                    autoFocus={!linked}
                    value={draft.name}
                    onChange={(e) => patch({ name: e.target.value })}
                    onKeyDown={(e) => e.key === "Enter" && save()}
                    className="h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-1 text-display font-semibold tracking-tight focus-visible:ring-0 md:text-display dark:bg-transparent"
                    data-large-field
                  />
                  {!linked && (
                    <div className="w-36 shrink-0">
                      <AmountInput value={draft.amount} onChange={(amount) => patch({ amount })} />
                    </div>
                  )}
                </div>

                <KindReadout
                  draft={draft}
                  onChange={patch}
                  locked={Boolean(linked)}
                  trailing={
                    linked || preview === "context" ? undefined : (
                      <button
                        type="button"
                        aria-pressed={timeline}
                        title="Drag the dates on a timeline"
                        onClick={() => setTimeline((on) => !on)}
                        className={cn(
                          "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-footnote outline-none transition-[color,background-color,transform] duration-150 hover:bg-card hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]",
                          timeline ? "bg-card text-foreground" : "text-faint",
                        )}
                      >
                        <ChartNoAxesGantt className="size-3.5" aria-hidden />
                        Timeline
                      </button>
                    )
                  }
                />

                <AnimatePresence initial={false}>
                  {preview === "timeline" && timeline && !linked && (
                    <motion.div
                      key="timeline"
                      // The margin cancels the 20px flex gap a collapsed row would otherwise keep until it unmounts.
                      initial={{ height: 0, opacity: 0, marginTop: -20 }}
                      animate={{ height: "auto", opacity: 1, marginTop: 0 }}
                      exit={{ height: 0, opacity: 0, marginTop: -20 }}
                      transition={reveal}
                      className="shrink-0 overflow-hidden"
                    >
                      <TimelineTrack draft={draft} onChange={patch} domain={kindDomain(draft.kind, false)} />
                    </motion.div>
                  )}
                </AnimatePresence>

                {preview === "context" && (
                  <div className="flex flex-col gap-3">
                    {linked ? <PriceHistory payment={linked} kind={draft.kind} /> : <MonthStrip draft={draft} onChange={patch} />}
                    <MonthlyImpact draft={draft} />
                  </div>
                )}

                {linked ? (
                  <LinkedPayment
                    payment={linked}
                    history={bindingHistory({ kind: "payment", paymentId: linked.id }, draft)}
                    draft={draft}
                    showStrip={preview === "timeline"}
                    onUnlink={() => setLinked(null)}
                  />
                ) : (
                  bankConnected &&
                  (searching ? (
                    <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={reveal} className="flex flex-col gap-2">
                      <PaymentSearch onPick={(p) => link(p, draft.kind)} />
                      <Button variant="ghost" size="sm" className="self-start text-muted-foreground" onClick={() => setSearching(false)}>
                        Keep it manual
                      </Button>
                    </motion.div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setSearching(true)}
                      className="flex items-center gap-3 rounded-xl border border-dashed border-border px-3 py-3 text-left outline-none transition-colors hover:border-accent/60 hover:bg-card/50 focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      <Landmark className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-footnote text-foreground">Link a bank payment</span>
                        <span className="text-caption text-muted-foreground">Price and dates then update themselves.</span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
                    </button>
                  ))
                )}
              </DialogBody>

              <Button size="lg" className="h-11 bg-accent text-accent-foreground hover:bg-accent/90 active:scale-[0.98]" disabled={!ready} onClick={save}>
                Add item
              </Button>
            </div>
          )}
        </LayoutGroup>
      </DialogContent>
    </Dialog>
  );
}

function paymentDetail(payment: SketchPayment): string {
  return `${money(payment.amount)} · ${formatInterval(payment.intervalDays)} · ${payment.charges} charges`;
}

function DetectedRow({ payment, onPick }: { payment: SketchPayment; onPick: () => void }) {
  return (
    <li className="relative not-first:before:absolute not-first:before:top-0 not-first:before:right-0 not-first:before:left-15 not-first:before:h-px not-first:before:bg-border">
      <button
        type="button"
        onClick={onPick}
        className="flex w-full items-center gap-3 px-3 py-3 text-left outline-none transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-[0.99]"
      >
        <KindGlyph kind={payment.kind} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-subhead text-foreground">{payment.merchant}</span>
          <span className="truncate text-footnote tabular-nums text-muted-foreground">{paymentDetail(payment)}</span>
        </span>
        <span className="shrink-0 text-footnote font-medium text-accent">Add</span>
      </button>
    </li>
  );
}

// Grows with its results instead of scrolling inside a fixed box; the sheet itself scrolls.
function PaymentSearch({ onPick }: { onPick: (payment: SketchPayment) => void }) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const results = DETECTED.filter((p) => p.merchant.toLowerCase().includes(needle));

  return (
    <div className="flex flex-col gap-2">
      <InputGroup>
        <InputGroupAddon>
          <Search className="size-4" aria-hidden />
        </InputGroupAddon>
        <InputGroupInput autoFocus aria-label="Search payments" placeholder="Search payments" value={query} onChange={(e) => setQuery(e.target.value)} />
      </InputGroup>
      {results.length ? (
        <ul className="flex flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          {results.map((payment) => (
            <DetectedRow key={payment.id} payment={payment} onPick={() => onPick(payment)} />
          ))}
        </ul>
      ) : (
        <p className="px-1 py-3 text-footnote text-muted-foreground">No payment matches &ldquo;{query.trim()}&rdquo;.</p>
      )}
    </div>
  );
}

function LinkedPayment({
  payment,
  history,
  draft,
  showStrip,
  onUnlink,
}: {
  payment: SketchPayment;
  history: number[];
  draft: SketchDraft;
  showStrip: boolean;
  onUnlink: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reveal}
      className="flex flex-col gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10"
    >
      <div className="flex items-center gap-3">
        <Landmark className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-footnote text-foreground">Linked to {payment.merchant}</span>
          <span className="truncate text-caption text-muted-foreground">Price, dates and history update themselves from your bank.</span>
        </span>
        <Button variant="ghost" size="sm" onClick={onUnlink}>
          Unlink
        </Button>
      </div>
      {showStrip && <ScheduleStrip draft={draft} history={history} domain={kindDomain(draft.kind, true)} />}
    </motion.div>
  );
}
