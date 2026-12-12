"use client";

import { useEffect, useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { useDebouncedSave } from "@/lib/save";

// Long enough that a typing burst doesn't spam PATCH /items/:id, short
// enough that a reload right after typing rarely loses anything.
const SAVE_DEBOUNCE_MS = 800;

// The item's free-text notes: always editable, saved as you type.
export function ItemNotesField({
  id,
  notes,
  onSave,
}: {
  id?: string;
  notes?: string;
  onSave: (notes: string) => Promise<unknown>;
}) {
  const [value, setValue] = useState(notes ?? "");
  const { schedule, flush, hasUnsaved } = useDebouncedSave(onSave, SAVE_DEBOUNCE_MS);

  // Newer notes from elsewhere never replace an edit that isn't saved yet.
  useEffect(() => {
    if (!hasUnsaved()) setValue(notes ?? "");
  }, [notes, hasUnsaved]);

  return (
    <Textarea
      id={id}
      value={value}
      onChange={(e) => {
        setValue(e.target.value);
        schedule(e.target.value);
      }}
      onBlur={flush}
      aria-label="Notes"
      placeholder="Add a note…"
      className="min-h-20 resize-none rounded-xl px-4 py-3 text-callout leading-relaxed"
    />
  );
}
