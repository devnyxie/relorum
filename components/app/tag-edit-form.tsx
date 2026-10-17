"use client";

import { useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { TAG_COLORS, type Tag, type TagColor, tagColorVar } from "@/lib/domain";
import { cn } from "@/lib/utils";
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
  onChange: (patch: { name?: string; color?: TagColor }) => Promise<unknown>;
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
      <TagColorPicker value={tag.color} onChange={(color) => saveWithFeedback(() => onChange({ color }))} />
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
  onCreate: (name: string, color?: TagColor) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<TagColor>();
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
      <TagColorPicker value={color} onChange={setColor} />
      <Button type="submit" size="sm" className="self-end" disabled={!trimmed || saving}>
        Add tag
      </Button>
    </form>
  );
}

function TagColorPicker({ value, onChange }: { value?: TagColor; onChange: (color: TagColor) => void }) {
  return (
    <div role="radiogroup" aria-label="Colour" className="grid grid-cols-7 gap-1.5">
      {TAG_COLORS.map((color) => {
        const selected = color === value;
        return (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={color}
            onClick={() => !selected && onChange(color)}
            className={cn(
              "flex size-7 items-center justify-center rounded-full outline-none transition-transform focus-visible:ring-2 focus-visible:ring-ring active:scale-90",
              selected && "ring-2 ring-foreground/70 ring-offset-2 ring-offset-popover",
            )}
            style={{ backgroundColor: tagColorVar(color) }}
          >
            {selected && <Check className="size-3.5 text-black/70" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}
