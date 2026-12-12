"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { type Tag } from "@/lib/domain";
import { type PaletteColor } from "@/lib/palette";
import { ColorPicker } from "./color-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveWithFeedback } from "@/lib/save";

// Rename, recolour or delete one tag. The colour applies the moment it's
// tapped; the name on Enter or when the field loses focus.
export function TagEditForm({
  tag,
  onChange,
  onDelete,
}: {
  tag: Tag;
  onChange: (patch: { name?: string; color?: PaletteColor }) => Promise<unknown>;
  onDelete: () => void;
}) {
  const [name, setName] = useState(tag.name);

  const commitName = async () => {
    const next = name.trim();
    if (!next || next === tag.name) return setName(tag.name);
    if (!(await saveWithFeedback(() => onChange({ name: next })))) setName(tag.name);
  };

  return (
    <div className="flex flex-col gap-3">
      <Input
        aria-label="Tag name"
        value={name}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        onBlur={commitName}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commitName();
          }
        }}
      />
      <ColorPicker value={tag.color} onChange={(color) => saveWithFeedback(() => onChange({ color }))} />
      <Button variant="ghost" size="sm" className="self-start text-destructive hover:text-destructive" onClick={onDelete}>
        <Trash2 className="size-3.5" />
        Delete tag
      </Button>
    </div>
  );
}

// Name and optional colour for a new tag; without a colour the server picks
// the next one the user isn't using yet. Resolves to whether it was created,
// so a rejected name (a duplicate, say) keeps the form open to fix.
export function TagCreateForm({
  onCreate,
}: {
  onCreate: (name: string, color?: PaletteColor) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<PaletteColor>();
  const [saving, setSaving] = useState(false);
  const trimmed = name.trim();

  const submit = async () => {
    if (!trimmed || saving) return;
    setSaving(true);
    const created = await onCreate(trimmed, color);
    setSaving(false);
    if (created) {
      setName("");
      setColor(undefined);
    }
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Input
        aria-label="Tag name"
        placeholder="Tag name"
        autoFocus
        value={name}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
      />
      <ColorPicker value={color} onChange={setColor} />
      <Button type="submit" size="sm" className="self-end" disabled={!trimmed || saving}>
        Add tag
      </Button>
    </form>
  );
}
