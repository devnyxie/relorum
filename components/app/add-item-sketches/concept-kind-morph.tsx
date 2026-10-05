"use client";

import { useEffect, useState } from "react";
import { LayoutGroup, motion } from "motion/react";
import { Landmark, X } from "lucide-react";
import { CATEGORIES, type ItemType } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Field } from "../item-form-field";
import { BankBindingPicker } from "./bank-binding-picker";
import {
  EMPTY_BINDING,
  KIND_COPY,
  KIND_ORDER,
  SKETCH_PAYMENTS,
  isBindingComplete,
  type SketchBinding,
  type SketchPayment,
} from "./sketch-domain";
import { KindGlyph, ScheduleFields, kindTint } from "./sketch-fields";
import { saveSketch, useSketchDraft, type ConceptProps } from "./use-sketch-draft";

type Source = "manual" | "bank";

const NAME_LABEL: Record<ItemType, string> = {
  consumable: "What runs out?",
  subscription: "What charges you?",
  durable: "What wears out?",
  obligation: "What falls due?",
};

const SOURCE_OPTIONS: { value: Source; label: string }[] = [
  { value: "manual", label: "I'll enter them" },
  { value: "bank", label: "From my bank" },
];

const morph = { type: "spring", bounce: 0, duration: 0.45 } as const;

function bindingDetail(binding: SketchBinding): string {
  switch (binding.kind) {
    case "payment":
      return `linked to ${SKETCH_PAYMENTS.find((p) => p.id === binding.paymentId)?.merchant}`;
    case "category":
      return `following ${CATEGORIES.find((c) => c.id === binding.category)?.name}`;
    case "keyword":
      return `following "${binding.keyword.trim()}"`;
  }
}

export function ConceptKindMorph({ open, onOpenChange }: ConceptProps) {
  const { draft, patch, setKind, reset, ready } = useSketchDraft();
  const [stage, setStage] = useState<"pick" | "form">("pick");
  const [source, setSource] = useState<Source>("manual");
  const [binding, setBinding] = useState<SketchBinding>(EMPTY_BINDING);
  // Starting from the bank means the payment decides the kind, instead of the tile.
  const [kindFromBank, setKindFromBank] = useState(false);

  useEffect(() => {
    if (!open) return;
    reset();
    setStage("pick");
    setSource("manual");
    setBinding(EMPTY_BINDING);
    setKindFromBank(false);
  }, [open, reset]);

  const startWithKind = (kind: ItemType) => {
    setKind(kind);
    setStage("form");
  };

  const startFromBank = () => {
    setSource("bank");
    setKindFromBank(true);
    setStage("form");
  };

  const followPayment = (payment: SketchPayment) => {
    if (!draft.name.trim()) patch({ name: payment.merchant });
    if (kindFromBank) setKind(payment.kind);
  };

  const canSave = ready && (source === "manual" || isBindingComplete(binding));

  const save = () => {
    if (!canSave) return;
    saveSketch("Kind morph", draft, source === "bank" ? bindingDetail(binding) : undefined);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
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
                <Button variant="ghost" size="sm" onClick={() => setStage("pick")}>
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
                  <Field label={NAME_LABEL[draft.kind]} htmlFor="morph-name">
                    <Input
                      id="morph-name"
                      autoFocus={source === "manual"}
                      value={draft.name}
                      onChange={(e) => patch({ name: e.target.value })}
                      onKeyDown={(e) => e.key === "Enter" && save()}
                    />
                  </Field>

                  <div className="flex flex-col gap-2">
                    <p className="text-caption2 font-medium tracking-wide text-faint uppercase">Where do the details come from?</p>
                    <SegmentedControl ariaLabel="Source of the details" value={source} options={SOURCE_OPTIONS} onChange={setSource} />
                  </div>

                  {source === "manual" ? (
                    <ScheduleFields idPrefix="morph" draft={draft} onChange={patch} />
                  ) : (
                    <>
                      <BankBindingPicker binding={binding} onChange={setBinding} onPayment={followPayment} />
                      <p className="flex items-start gap-2 text-footnote text-muted-foreground">
                        <Landmark className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                        Price, dates and history update themselves from your bank.
                      </p>
                    </>
                  )}
                </DialogBody>

                <Button size="lg" className="h-11 bg-accent text-accent-foreground hover:bg-accent/90 active:scale-[0.98]" disabled={!canSave} onClick={save}>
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
                    onClick={() => startWithKind(kind)}
                    className="flex h-36 flex-col items-start justify-between rounded-xl p-4 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50"
                    style={{ backgroundColor: kindTint(kind, 10), boxShadow: `inset 0 0 0 1px ${kindTint(kind, 24)}` }}
                  >
                    <KindGlyph kind={kind} />
                    <span className="flex flex-col gap-0.5">
                      <span className="text-callout font-medium text-foreground">{KIND_COPY[kind].title}</span>
                      <span className="text-caption text-muted-foreground">{KIND_COPY[kind].example}</span>
                    </span>
                  </motion.button>
                ))}
              </div>
              <Button variant="ghost" size="lg" className="h-11 justify-center text-muted-foreground" onClick={startFromBank}>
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
