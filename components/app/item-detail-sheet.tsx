"use client";

import { useEffect, useState } from "react";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { useIsDesktop } from "@/lib/use-is-desktop";

// The one item/goal detail sheet, at every width - a right-side panel on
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
// sr-only the way the old two variants both left it.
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
  const isDesktop = useIsDesktop();
  // Every caller of this sheet only puts it in the tree at the moment it
  // opens (goal-detail-sheet.tsx's viewingGoalId, the /items/[id] route
  // intercept) and hands it `open` already true - there's no prior
  // "closed" frame for the Drawer to transition from, so it would just
  // appear instantly. `visible` gives it that frame: paint closed first,
  // then flip true a tick later so there's a real open transition to
  // animate, exactly the same trick a manually-triggered Radix/Base UI
  // dialog needs when nothing renders it before the moment it opens.
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!open) {
      setVisible(false);
      return;
    }
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, [open]);

  if (isDesktop === null) return null;

  return (
    <Drawer
      open={visible}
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
