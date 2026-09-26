"use client";

import { Drawer } from "vaul";

// The unified item detail's sheet chrome - a right-side panel (Vaul's
// direction="right") instead of the old mini panel + separate full page.
// No drag handle: a handle/swipe-to-dismiss is a bottom-sheet convention,
// not a side panel's - here dismissal is backdrop-tap, Esc, or the X in
// ItemDetailBody's header. handleOnly (with no Handle rendered) disables
// whole-content dragging entirely, which would otherwise fight the
// inline-editable text/buttons filling the content.
export function ItemDetailSheet({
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
    <Drawer.Root open={open} onOpenChange={onOpenChange} direction="right" handleOnly>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-(--z-overlay-backdrop) bg-black/40" />
        <Drawer.Content
          className="fixed inset-y-0 right-0 z-(--z-overlay-content) flex h-full w-full max-w-2xl flex-col overflow-hidden border-l border-border bg-surface outline-none"
          aria-describedby={undefined}
        >
          <Drawer.Title className="sr-only">{title}</Drawer.Title>
          {children}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
