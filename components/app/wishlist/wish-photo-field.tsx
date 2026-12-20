"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const imageIn = (files: FileList | null | undefined) => Array.from(files ?? []).find((f) => f.type.startsWith("image/"));

// A wish's photo: chosen, dropped, or pasted while `active` (its sheet is
// open). `preview` is the current picture, null for none.
export function WishPhotoField({
  preview,
  active,
  busy = false,
  onPick,
  onRemove,
}: {
  preview: React.ReactNode | null;
  active: boolean;
  busy?: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!active) return;
    function onPaste(e: ClipboardEvent) {
      const file = imageIn(e.clipboardData?.files);
      if (!file) return;
      e.preventDefault();
      onPick(file);
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [active, onPick]);

  const choose = () => input.current?.click();
  const dropProps = {
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const file = imageIn(e.dataTransfer.files);
      if (file) onPick(file);
    },
  };

  return (
    <div className="flex flex-col gap-2" {...dropProps}>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = imageIn(e.target.files);
          if (file) onPick(file);
          e.target.value = "";
        }}
      />
      {preview ? (
        <>
          <div className={cn("relative overflow-hidden rounded-2xl ring-1 ring-foreground/8", dragging && "ring-2 ring-accent")}>
            {preview}
            {busy && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                <Loader2 className="size-6 animate-spin text-white" />
              </div>
            )}
          </div>
          <div className="flex justify-end gap-1">
            <Button type="button" variant="ghost" size="sm" onClick={choose} disabled={busy}>
              Replace
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={onRemove} disabled={busy}>
              Remove
            </Button>
          </div>
        </>
      ) : (
        <button
          type="button"
          onClick={choose}
          disabled={busy}
          className={cn(
            "flex h-28 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-border text-center transition-colors hover:border-accent/50",
            dragging && "border-accent bg-accent/5",
          )}
        >
          {busy ? <Loader2 className="size-5 animate-spin text-muted-foreground" /> : <ImagePlus className="size-5 text-muted-foreground" strokeWidth={1.75} />}
          <span className="text-footnote text-foreground">Add a photo</span>
          <span className="text-caption text-muted-foreground">Paste, drop or choose one</span>
        </button>
      )}
    </div>
  );
}
