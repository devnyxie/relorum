import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

// Every edit of existing data reports through here, so "Saved" and save
// errors look and stack the same everywhere. Data hooks throw; they never
// toast an edit themselves.
export const SAVE_TOAST_ID = "save";

// Thrown when the user backs out of a save midway (e.g. declines a
// confirm) - reverts silently, no error toast.
export class SaveCancelled extends Error {
  constructor() {
    super("Save cancelled");
  }
}

export async function saveWithFeedback(work: () => Promise<unknown>, failure = "Couldn't save"): Promise<boolean> {
  try {
    await work();
    toast.success("Saved", { id: SAVE_TOAST_ID });
    return true;
  } catch (err) {
    if (err instanceof SaveCancelled) return false;
    toast.error(err instanceof Error ? err.message : failure, { id: SAVE_TOAST_ID });
    return false;
  }
}

// Serializes saves of one value: never two requests in flight, and only
// the latest pending value is sent next. Most updates are full-replace
// PATCHes, so overlapping responses landing out of order would let a stale
// one win. Each push resolves with the outcome once the queue drains.
export function createSaveQueue<T>(run: (value: T) => Promise<boolean>) {
  let pending: { value: T } | null = null;
  let running: Promise<boolean> | null = null;

  async function drain(): Promise<boolean> {
    let ok = true;
    while (pending) {
      const { value } = pending;
      pending = null;
      ok = await run(value);
    }
    running = null;
    return ok;
  }

  return {
    push(value: T): Promise<boolean> {
      pending = { value };
      running ??= drain();
      return running;
    },
    isBusy: () => running !== null,
  };
}

export function useSerialSave<T>(save: (value: T) => Promise<unknown>, failure?: string) {
  const saveRef = useRef(save);
  saveRef.current = save;
  const [queue] = useState(() =>
    createSaveQueue<T>((value) => saveWithFeedback(() => saveRef.current(value), failure)),
  );
  return { queue: queue.push, isBusy: queue.isBusy };
}

// Debounced variant for continuous typing (the item description). Flushes
// on blur and on unmount so nothing typed is lost.
export function useDebouncedSave<T>(save: (value: T) => Promise<unknown>, delayMs: number) {
  const { queue, isBusy } = useSerialSave(save);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<{ value: T } | null>(null);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!latest.current) return;
    const { value } = latest.current;
    latest.current = null;
    queue(value);
  }, [queue]);

  const schedule = useCallback(
    (value: T) => {
      latest.current = { value };
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, delayMs);
    },
    [flush, delayMs],
  );

  useEffect(() => flush, [flush]);

  // True while anything typed isn't confirmed saved yet - callers must not
  // overwrite local text from props then.
  const hasUnsaved = useCallback(() => latest.current !== null || isBusy(), [isBusy]);

  return { schedule, flush, hasUnsaved };
}
