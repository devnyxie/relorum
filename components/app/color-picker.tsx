"use client";

import { Check } from "lucide-react";
import { PALETTE_COLORS, type PaletteColor, paletteVar } from "@/lib/palette";
import { cn } from "@/lib/utils";

// The palette as a row of swatches - tags and accounts pick colours here;
// accounts pass ACCOUNT_COLORS.
export function ColorPicker({
  value,
  onChange,
  colors = PALETTE_COLORS,
}: {
  value?: PaletteColor;
  onChange: (color: PaletteColor) => void;
  colors?: readonly PaletteColor[];
}) {
  return (
    <div role="radiogroup" aria-label="Colour" className="grid grid-cols-7 gap-1.5">
      {colors.map((color) => {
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
            style={{ backgroundColor: paletteVar(color) }}
          >
            {selected && <Check className="size-3.5 text-black/70" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}
