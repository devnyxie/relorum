"use client";

import { useEffect, useState } from "react";
import { type ItemType } from "@/lib/domain";
import {
  EMPTY_BINDING,
  SKETCH_EXPENSE_CATEGORIES,
  SKETCH_PAYMENTS,
  isBindingComplete,
  scheduleFromPayment,
  type SketchBinding,
  type SketchPayment,
} from "./sketch-domain";
import { saveSketch, useSketchDraft } from "./use-sketch-draft";

export type Source = "manual" | "bank";
export type Stage = "pick" | "form";

export const SOURCE_OPTIONS: { value: Source; label: string }[] = [
  { value: "manual", label: "I'll enter them" },
  { value: "bank", label: "From my bank" },
];

function bindingDetail(binding: SketchBinding): string {
  switch (binding.kind) {
    case "payment":
      return `linked to ${SKETCH_PAYMENTS.find((p) => p.id === binding.paymentId)?.merchant}`;
    case "category":
      return `following ${SKETCH_EXPENSE_CATEGORIES.find((c) => c.id === binding.category)?.name}`;
    case "keyword":
      return `following "${binding.keyword.trim()}"`;
  }
}

// The choose-a-kind, then fill-it-in flow, including following the bank instead of entering details.
export function useKindFlow(open: boolean) {
  const { draft, patch, setKind, reset, ready } = useSketchDraft();
  const [stage, setStage] = useState<Stage>("pick");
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
    patch(scheduleFromPayment(payment));
  };

  const bound = source === "bank" && isBindingComplete(binding);
  const canSave = ready && (source === "manual" || bound);

  const commit = (concept: string): boolean => {
    if (!canSave) return false;
    saveSketch(concept, draft, source === "bank" ? bindingDetail(binding) : undefined);
    return true;
  };

  return {
    draft,
    patch,
    stage,
    setStage,
    source,
    setSource,
    binding,
    setBinding,
    bound,
    canSave,
    startWithKind,
    startFromBank,
    followPayment,
    commit,
  };
}
