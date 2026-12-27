"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { SAVE_TOAST_ID, saveWithFeedback } from "@/lib/save";

const imageIn = (files: FileList | null | undefined) => Array.from(files ?? []).find((f) => f.type.startsWith("image/"));

// The ways a photo comes in: chosen, dropped on `dropProps`, or pasted
// while `active` (its sheet is open). Render `inputProps` on an <input>.
export function usePhotoInput({ active, onPick }: { active: boolean; onPick: (file: File) => void }) {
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

  return {
    dragging,
    choose: () => input.current?.click(),
    inputProps: {
      ref: input,
      type: "file",
      accept: "image/png,image/jpeg,image/webp",
      className: "hidden",
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = imageIn(e.target.files);
        if (file) onPick(file);
        e.target.value = "";
      },
    },
    dropProps: {
      onDragOver: (e: React.DragEvent) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      },
      onDragLeave: (e: React.DragEvent) => {
        // Moving onto something inside isn't leaving.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        setDragging(false);
        const file = imageIn(e.dataTransfer.files);
        if (file) onPick(file);
      },
    },
  };
}

// Saves a photo and takes it off again. Removing needs no confirm: the
// picture is held on to, so Undo can put it back.
export function usePhotoSaver({
  src,
  onSet,
  onRemove,
}: {
  src: string | null;
  onSet: (file: Blob) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (work: () => Promise<unknown>) => {
    setBusy(true);
    await work();
    setBusy(false);
  }, []);

  const pick = useCallback((file: Blob) => run(() => saveWithFeedback(() => onSet(file))), [run, onSet]);

  const remove = () =>
    run(async () => {
      try {
        const kept = src ? await fetch(src).then((res) => (res.ok ? res.blob() : null), () => null) : null;
        await onRemove();
        toast.success("Photo removed", { id: SAVE_TOAST_ID, action: kept ? { label: "Undo", onClick: () => pick(kept) } : undefined });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't remove the photo", { id: SAVE_TOAST_ID });
      }
    });

  return { busy, pick, remove };
}
