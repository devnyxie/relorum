"use client";

import { Drawer } from "@base-ui/react/drawer";

// The item detail sheet's desktop/laptop variant - a floating panel with a
// margin on every edge, Base UI-native. Built on @base-ui/react's native
// Drawer (the same library this app's own Dialog already uses), which
// fixed the pointer-events conflict Vaul's Radix-Dialog internals had with
// this app's other dialogs.
//
// The floating look comes from Drawer.Viewport's own padding (p-4 below) -
// a real Base UI mechanism (its docs call this --viewport-padding), not a
// custom hack.
export function ItemDetailSheetDesktop({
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
    <Drawer.Root open={open} onOpenChange={onOpenChange} swipeDirection="right">
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 z-40 bg-black/40 transition-opacity duration-300 data-starting-style:opacity-0 data-ending-style:opacity-0" />
        <Drawer.Viewport className="fixed inset-0 z-50 flex items-stretch justify-end p-4">
          <Drawer.Popup className="flex h-full w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl outline-none transform-[translateX(var(--drawer-swipe-movement-x))] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] data-starting-style:translate-x-full data-ending-style:translate-x-full">
            <Drawer.Title className="sr-only">{title}</Drawer.Title>
            {children}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
