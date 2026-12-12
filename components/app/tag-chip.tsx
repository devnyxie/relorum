import { type Tag } from "@/lib/domain";
import { type PaletteColor, paletteVar } from "@/lib/palette";
import { cn } from "@/lib/utils";

export function TagDot({ color, className }: { color: PaletteColor; className?: string }) {
  return <span aria-hidden className={cn("size-2 shrink-0 rounded-full", className)} style={{ backgroundColor: paletteVar(color) }} />;
}

// A tag as a soft pill in its own colour.
export function TagChip({ tag, className }: { tag: Tag; className?: string }) {
  const color = paletteVar(tag.color);
  return (
    <span
      className={cn("inline-flex h-5 max-w-40 shrink-0 items-center rounded-full px-2 text-caption2 font-medium", className)}
      style={{ backgroundColor: `color-mix(in oklab, ${color} 16%, transparent)`, color }}
    >
      <span className="truncate">{tag.name}</span>
    </span>
  );
}
