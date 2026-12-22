"use client";

import { Camera, ImagePlus, Images, Loader2, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Photo } from "@/lib/photos";
import { cn } from "@/lib/utils";
import { ColorWash } from "./color-wash";
import { photoAspect, PhotoFill } from "./photo-fill";
import { usePhotoInput, usePhotoSaver } from "./use-photo-input";

const GLASS =
  "bg-black/40 text-white ring-1 ring-white/20 backdrop-blur-xl transition-colors outline-none hover:bg-black/60 focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60";

// The top of a detail, with the photo's one button: the photo framed under
// the toolbar, or a wash of the detail's colour, edge to edge behind it.
// DetailIdentity's icon is cut into the wash, never into a photo.
export function DetailCover({
  photo,
  color,
  active,
  onSet,
  onRemove,
  className,
}: {
  photo: (Photo & { src: string }) | null;
  color: string;
  // Takes a pasted picture only while its detail is the one on screen.
  active: boolean;
  onSet: (file: Blob) => Promise<void>;
  onRemove: () => Promise<void>;
  className?: string;
}) {
  const { busy, pick, remove } = usePhotoSaver({ src: photo?.src ?? null, onSet, onRemove });
  const { choose, dragging, inputProps, dropProps } = usePhotoInput({ active: active && !busy, onPick: pick });

  return (
    <div
      data-slot={photo ? "detail-photo" : "detail-cover"}
      // An explicit width: with an auto one, max-h shrinks a tall photo's width through its aspect ratio.
      className={cn("relative w-full shrink-0 overflow-hidden", photo ? "max-h-[70vh] rounded-2xl ring-1 ring-foreground/10" : "h-44", className)}
      style={photo ? { aspectRatio: photoAspect(photo) } : undefined}
      {...dropProps}
    >
      <input {...inputProps} />
      {photo ? (
        <PhotoFill src={photo.src} photo={photo} className="absolute inset-0" />
      ) : (
        <ColorWash color={color} />
      )}
      {dragging && <div className="pointer-events-none absolute inset-0 bg-accent/20 ring-2 ring-inset ring-accent" />}

      <div className={cn("absolute bottom-3", photo ? "right-3" : "right-4")}>
        {photo ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<button type="button" aria-label="Change photo" disabled={busy} className={cn("flex size-11 items-center justify-center rounded-full", GLASS)} />}
            >
              {busy ? <Loader2 className="size-4.5 animate-spin" /> : <Camera className="size-4.5" />}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={choose}>
                <Images />
                Replace photo
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={remove}>
                <Trash2 />
                Remove photo
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <button
            type="button"
            onClick={choose}
            disabled={busy}
            title="Choose, paste or drop one"
            className={cn("flex h-9 items-center gap-2 rounded-full px-4 text-footnote font-medium pointer-coarse:h-11", GLASS)}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
            Add photo
          </button>
        )}
      </div>
    </div>
  );
}
