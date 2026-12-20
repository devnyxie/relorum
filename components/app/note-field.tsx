"use client";

import { useEffect, useId, useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { MAX_TRANSACTION_NOTE_LENGTH } from "@/lib/accounts-api";
import { useDebouncedSave } from "@/lib/save";
import { Field } from "./item-form-field";

// A labelled free-text note, the same on transactions and wishes, with
// the transaction note's length limit.
export function NoteField({
  value,
  onChange,
  onBlur,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  placeholder: string;
}) {
  const id = useId();
  return (
    <Field label="Note" htmlFor={id}>
      <Textarea
        id={id}
        placeholder={placeholder}
        value={value}
        maxLength={MAX_TRANSACTION_NOTE_LENGTH}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        rows={2}
      />
    </Field>
  );
}

// Long enough that a typing burst is one save, short enough that leaving
// right after typing rarely loses anything.
const SAVE_DEBOUNCE_MS = 800;

// NoteField on something that already exists: saved as you type.
export function AutosaveNoteField({
  note,
  onSave,
  placeholder,
}: {
  note?: string;
  onSave: (note: string) => Promise<unknown>;
  placeholder: string;
}) {
  const [value, setValue] = useState(note ?? "");
  const { schedule, flush, hasUnsaved } = useDebouncedSave(onSave, SAVE_DEBOUNCE_MS);

  // Newer notes from elsewhere never replace an edit that isn't saved yet.
  useEffect(() => {
    if (!hasUnsaved()) setValue(note ?? "");
  }, [note, hasUnsaved]);

  return (
    <NoteField
      value={value}
      onChange={(next) => {
        setValue(next);
        schedule(next.trim());
      }}
      onBlur={flush}
      placeholder={placeholder}
    />
  );
}
