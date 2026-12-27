import { useEffect, useRef, useState } from "react";
import { GLIDE, useGlide } from "./use-glide";

// Leaving is quicker than arriving: there is nothing new to take in.
const CLOSING = 0.25;

export interface OpenMonth {
  // Goes around the card, for Escape and for handing the focus back.
  rootProps: { ref: React.RefObject<HTMLDivElement | null>; onKeyDown: (event: React.KeyboardEvent) => void };
  closeRef: React.RefObject<HTMLButtonElement | null>;
  index: number;
  open: boolean;
  // 0 in the river, 1 fully open.
  t: number;
  // True until the river has closed again.
  parted: boolean;
  show: (index: number) => void;
  close: (event: React.MouseEvent) => void;
  move: (by: -1 | 1) => void;
}

// Which month is taken out of the river, and how far out it is. Escape first tries `stepBack`,
// which says whether there was something to leave before the month itself.
export function useOpenMonth(count: number, onClosing: (index: number) => void, stepBack: () => boolean): OpenMonth {
  const [index, setIndex] = useState(count - 1);
  const [open, setOpen] = useState(false);
  const [t] = useGlide([open ? 1 : 0], open ? GLIDE.duration : CLOSING);
  const root = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const parted = open || t > 0;

  useEffect(() => {
    if (open) closeRef.current?.focus({ preventScroll: true });
    else if (wasOpen.current && !parted) root.current?.querySelectorAll<HTMLElement>("[data-month]")[index]?.focus({ preventScroll: true });
    if (open || !parted) wasOpen.current = open;
  }, [open, parted, index]);

  const leave = () => {
    onClosing(index);
    setOpen(false);
  };

  return {
    rootProps: {
      ref: root,
      onKeyDown: (event) => {
        if (!open || event.key !== "Escape") return;
        // What had the focus may be gone with that step, and the next Escape with it.
        if (stepBack()) closeRef.current?.focus({ preventScroll: true });
        else leave();
      },
    },
    closeRef,
    index,
    open,
    t,
    parted,
    show: (i) => {
      setIndex(i);
      setOpen(true);
    },
    // A double-click on a month would open and shut it.
    close: (event) => {
      if (open && event.detail < 2) leave();
    },
    move: (by) => {
      const next = Math.min(count - 1, Math.max(0, index + by));
      setIndex(next);
      // An arrow that disables itself drops the focus, and Escape with it.
      if (next === 0 || next === count - 1) closeRef.current?.focus({ preventScroll: true });
    },
  };
}
