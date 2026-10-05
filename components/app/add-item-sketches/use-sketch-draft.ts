"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { type ItemType } from "@/lib/domain";
import { type SketchDraft, newDraft, withKind } from "./sketch-domain";

export interface ConceptProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // The launcher the concept grows from, for the ones anchored to it.
  anchor: React.RefObject<HTMLElement | null>;
}

export function useSketchDraft(initialKind: ItemType = "subscription") {
  const [draft, setDraft] = useState<SketchDraft>(() => newDraft(initialKind));

  const patch = useCallback((next: Partial<SketchDraft>) => setDraft((d) => ({ ...d, ...next })), []);
  const setKind = useCallback((kind: ItemType) => setDraft((d) => withKind(d, kind)), []);
  const reset = useCallback((kind: ItemType = initialKind) => setDraft(newDraft(kind)), [initialKind]);

  return { draft, patch, setKind, reset, ready: draft.name.trim().length > 0 };
}

export function saveSketch(concept: string, draft: SketchDraft, detail?: string) {
  toast.success(`${draft.name.trim()} added`, {
    description: `${concept} sketch${detail ? `, ${detail}` : ""}. Nothing was saved.`,
  });
}
