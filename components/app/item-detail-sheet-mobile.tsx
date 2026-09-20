"use client";

import { useEffect, useRef } from "react";
import { Drawer } from "vaul";

// Walks the handle's own subtree (Drawer.Handle renders a wrapper div
// around an inner hit-area span - the pointerdown that sets capture can
// land on either) to find whichever node actually holds capture for this
// pointer, since Vaul calls `event.target.setPointerCapture(...)`, not
// necessarily on the ref'd root.
function findCapturingElement(root: Element, pointerId: number): Element | null {
  if (root instanceof HTMLElement && root.hasPointerCapture(pointerId)) return root;
  for (const child of Array.from(root.children)) {
    const found = findCapturingElement(child, pointerId);
    if (found) return found;
  }
  return null;
}

// The item detail sheet's phone-width variant - a bottom sheet with a
// drag handle, the actual native iOS convention for this interaction
// (Wallet, Reminders, Settings) at phone width, as opposed to the
// desktop/laptop variant's flush side panel (item-detail-sheet-baseui.tsx),
// which matches iPadOS/macOS split-view instead. Built on Vaul rather than
// Base UI's Drawer since Vaul's rubber-band drag/handle feel is what this
// was originally built and tuned against.
//
// shouldScaleBackground gives the sheet the real iOS depth cue - the app
// shell behind it recedes/rounds rather than just sitting flat under a
// dimming scrim - reading `[data-vaul-drawer-wrapper]` on the app shell's
// root element (see app/(app)/layout.tsx).
export function ItemDetailSheetMobile({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: React.ReactNode;
}) {
  const handleRef = useRef<HTMLDivElement>(null);

  // Confirmed upstream Vaul bug (github.com/emilkowalski/vaul/issues/483,
  // worst on WebKit/Safari): a native <select>'s OS-level popup can swallow
  // the pointerup that should end a drag, leaving the handle's pointer
  // capture stuck open - the next bare mouse move then reads as an active
  // drag, so the sheet closes if you so much as breathe on it after
  // touching a <select> inside. Vaul exposes no public API to reset this,
  // so this pre-emptively releases any capture the handle holds the
  // instant ANY <select> starts to open (pointerdown, capture phase - runs
  // before the native popup takes over the event loop). A no-op the vast
  // majority of the time, when nothing was actually stuck.
  useEffect(() => {
    function releaseStaleCapture(e: PointerEvent) {
      if (!(e.target instanceof HTMLSelectElement) || !handleRef.current) return;
      findCapturingElement(handleRef.current, e.pointerId)?.releasePointerCapture(e.pointerId);
    }
    document.addEventListener("pointerdown", releaseStaleCapture, true);
    return () => document.removeEventListener("pointerdown", releaseStaleCapture, true);
  }, []);

  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} handleOnly shouldScaleBackground>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Drawer.Content
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-[85vh] flex-col overflow-hidden rounded-t-2xl border-t border-border bg-surface outline-none"
          aria-describedby={undefined}
        >
          <Drawer.Handle
            ref={handleRef}
            className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-border"
          />
          <Drawer.Title className="sr-only">{title}</Drawer.Title>
          {children}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
