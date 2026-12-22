"use client";

import { ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { usePhotoInput } from "../use-photo-input";

// A new wish's photo, before there's a wish to save it on: chosen, dropped,
// or pasted while `active` (its sheet is open). `preview` is the current picture, null for none.
export function WishPhotoField({
  preview,
  active,
  onPick,
  onRemove,
}: {
  preview: React.ReactNode | null;
  active: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  const { choose, dragging, inputProps, dropProps } = usePhotoInput({ active, onPick });

  return (
    <div className="flex flex-col gap-2" {...dropProps}>
      <input {...inputProps} />
      {preview ? (
        <>
          <div className={cn("relative overflow-hidden rounded-2xl ring-1 ring-foreground/8", dragging && "ring-2 ring-accent")}>
            {preview}
          </div>
          <div className="flex justify-end gap-1">
            <Button type="button" variant="ghost" size="sm" onClick={choose}>
              Replace
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
              Remove
            </Button>
          </div>
        </>
      ) : (
        <button
          type="button"
          onClick={choose}
         
          className={cn(
            "flex h-28 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-border text-center transition-colors hover:border-accent/50",
            dragging && "border-accent bg-accent/5",
          )}
        >
          <ImagePlus className="size-5 text-muted-foreground" strokeWidth={1.75} />
          <span className="text-footnote text-foreground">Add a photo</span>
          <span className="text-caption text-muted-foreground">Paste, drop or choose one</span>
        </button>
      )}
    </div>
  );
}
