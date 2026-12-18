"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { closeButtonClassName } from "@/components/ui/close-button";
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { useIsDesktop } from "@/lib/use-is-desktop";

// Wrapper around @base-ui/react/dialog, following the same
// wrap-primitive-with-cn() convention as input.tsx/button.tsx. Controlled
// only (every call site here already owns its own `open` boolean in state),
// so Dialog.Trigger is left unexported - add it if an uncontrolled call site
// ever needs it.
//
// Responsive: a centred card from the desktop breakpoint up, the same
// swipe-to-dismiss bottom drawer the detail sheets use below it. Callers keep
// one API; the parts below read this context to render the matching
// primitive. Callers must keep the Dialog mounted and drive `open` - a Dialog
// that mounts already open has no frame to transition from.
const PhoneSheetContext = React.createContext(false);

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
};

function Dialog({ open, onOpenChange, children }: DialogProps) {
  const isDesktop = useIsDesktop();
  if (isDesktop === null) return null;
  if (isDesktop) {
    return (
      <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
        {children}
      </DialogPrimitive.Root>
    );
  }
  return (
    <PhoneSheetContext.Provider value>
      <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle swipeDirection="down">
        {children}
      </Drawer>
    </PhoneSheetContext.Provider>
  );
}

const dialogContentVariants = cva(
  "relative w-full rounded-xl border border-border bg-popover p-5 outline-none transition-all duration-150 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0",
  {
    variants: {
      size: {
        sm: "max-w-sm",
        md: "max-w-md",
        lg: "max-w-lg",
        xl: "max-w-xl",
      },
    },
    defaultVariants: { size: "md" },
  },
);

// Bundles Portal + Backdrop + Popup so callers never reassemble that trio -
// same visual chrome every hand-rolled modal in this app used to repeat
// (fixed inset-0 centering wrapper, blurred backdrop, rounded-xl popover
// panel), but the fade/scale transition is now driven by base-ui's own
// data-starting-style/data-ending-style lifecycle instead of tw-animate-css
// classes, so the exit animation actually plays instead of the panel just
// vanishing on close.
function DialogContent({
  className,
  size,
  anchor = "center",
  children,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Popup> &
  VariantProps<typeof dialogContentVariants> & {
    // "top" for a dialog whose height changes as it's used (steps, revealed
    // fields): its top edge stays put and only the bottom moves.
    anchor?: "center" | "top";
  }) {
  const isPhoneSheet = React.useContext(PhoneSheetContext);
  if (isPhoneSheet) {
    return (
      <DrawerContent>
        <div className="flex min-h-0 flex-1 flex-col p-5 pb-[calc(1.25rem+var(--safe-area-bottom))]">{children}</div>
      </DrawerContent>
    );
  }
  return (
    <DialogPrimitive.Portal>
      {/* pointer-events-auto: Vaul's drawer sets body.style.pointerEvents =
          "none" while a modal drawer is open (standard Radix Dialog
          behavior it inherits internally) - any dialog opened from inside
          the item detail sheet would otherwise inherit that "none" and be
          unclickable despite rendering on top. Explicitly re-asserting
          "auto" here breaks that inheritance regardless of what the drawer
          set on body. */}
      <div
        className={cn(
          "pointer-events-auto fixed inset-0 z-(--z-overlay-content) flex justify-center p-4",
          anchor === "top" ? "items-start pt-[8dvh]" : "items-center",
        )}
      >
        <DialogPrimitive.Backdrop className="scrim absolute inset-0 duration-150" />
        <DialogPrimitive.Popup className={cn(dialogContentVariants({ size }), className)} {...props}>
          {children}
        </DialogPrimitive.Popup>
      </div>
    </DialogPrimitive.Portal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mb-4 flex items-center justify-between", className)} {...props} />;
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  const Title = React.useContext(PhoneSheetContext) ? DrawerTitle : DialogPrimitive.Title;
  return <Title className={cn("text-subhead font-medium text-foreground", className)} {...props} />;
}

function DialogClose({ className, children, ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  const Close = React.useContext(PhoneSheetContext) ? DrawerClose : DialogPrimitive.Close;
  return (
    <Close aria-label="Close" className={cn(closeButtonClassName, className)} {...props}>
      {children}
    </Close>
  );
}

// The scroll area spans the panel's padding (-mx-5 px-5) and a little above
// and below (-my-1 py-1), so focus rings on content at its edges aren't
// clipped.
function DialogBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "-mx-5 -my-1 flex max-h-[70dvh] px-5 py-1 touch-pan-y flex-col gap-4 overflow-x-hidden overflow-y-auto max-md:min-h-0 max-md:max-h-none max-md:flex-1",
        className,
      )}
      {...props}
    />
  );
}

export { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose, DialogBody };
