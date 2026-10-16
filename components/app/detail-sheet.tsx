"use client";

import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { useIsDesktop } from "@/lib/use-is-desktop";

// The one detail sheet (items, goals, transactions...), at every width - a right-side panel on
// desktop, a bottom sheet on phone width, both the exact same Base UI
// Drawer (components/ui/drawer.tsx) just given a different swipeDirection/
// showSwipeHandle, mirroring shadcn's own "Responsive"/DrawerDemo pattern.
// Replaces the previous desktop (raw @base-ui/react/drawer) and mobile
// (Vaul) variants: Vaul had no way to keep its handle-only drag scoping
// once dragging needed to work on both a side panel and a bottom sheet,
// and the old desktop panel disabled dragging entirely rather than
// getting real edge-only drag - Base UI's Drawer does both correctly out
// of the box. No DrawerHeader/DrawerFooter - callers (GoalDetailBody,
// ItemDetailBody) render their own full header/body, so DrawerTitle stays
// sr-only the way the old two variants both left it. Callers keep it mounted
// and toggle `open` - a sheet that mounts already open has no closed frame to
// transition from - and pass retained content so it survives the exit.
export function DetailSheet({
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
  const isDesktop = useIsDesktop();
  if (isDesktop === null) return null;

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      showSwipeHandle={!isDesktop}
      swipeDirection={isDesktop ? "right" : "down"}
    >
      <DrawerContent className="data-[swipe-axis=x]:w-full data-[swipe-axis=x]:max-w-xl data-[swipe-axis=y]:max-h-[85vh]">
        <DrawerTitle className="sr-only">{title}</DrawerTitle>
        {children}
      </DrawerContent>
    </Drawer>
  );
}
