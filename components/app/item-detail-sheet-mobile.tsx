"use client";

import { Drawer } from "vaul";

// The item detail sheet's phone-width variant - a bottom sheet with a
// drag handle, the actual native iOS convention for this interaction
// (Wallet, Reminders, Settings) at phone width, as opposed to the
// desktop/laptop variant's flush side panel (item-detail-sheet-baseui.tsx),
// which matches iPadOS/macOS split-view instead. Built on Vaul rather than
// Base UI's Drawer since Vaul's rubber-band drag/handle feel is what this
// was originally built and tuned against.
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
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} handleOnly>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Drawer.Content
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-[85vh] flex-col overflow-hidden rounded-t-2xl border-t border-border bg-surface outline-none"
          aria-describedby={undefined}
        >
          <Drawer.Handle className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-border" />
          <Drawer.Title className="sr-only">{title}</Drawer.Title>
          {children}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
