import type { ItemType } from "@/lib/domain";
import { KIND_COPY, kindColorVar, kindTint } from "@/lib/item-kinds";
import { cn } from "@/lib/utils";

export function KindGlyph({ kind, className }: { kind: ItemType; className?: string }) {
  const Icon = KIND_COPY[kind].icon;
  return (
    <span
      className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", className)}
      style={{ backgroundColor: kindTint(kind, 16), color: kindColorVar(kind) }}
    >
      <Icon className="size-4.5" aria-hidden />
    </span>
  );
}
