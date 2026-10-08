"use client";

import { useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { TAG_COLORS, type Tag, type TagColor, tagColorVar } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Rename, recolour or delete one tag. The colour applies the moment it's
// tapped; the name on Enter or when the field loses focus.
export function TagEditForm({
  tag,
  onChange,
  onDelete,
}: {
  tag: Tag;
  onChange: (patch: { name?: string; color?: TagColor }) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(tag.name);

  const commitName = () => {
    const next = name.trim();
    if (next && next !== tag.name) onChange({ name: next });
    else setName(tag.name);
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
      <div role="radiogroup" aria-label="Colour" className="grid grid-cols-7 gap-1.5">
        {TAG_COLORS.map((color) => {
          const selected = color === tag.color;
          return (
            <button
              key={color}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={color}
              onClick={() => !selected && onChange({ color })}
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
      <Button variant="ghost" size="sm" className="self-start text-destructive hover:text-destructive" onClick={onDelete}>
        <Trash2 className="size-3.5" />
        Delete tag
      </Button>
    </div>
  );
}
