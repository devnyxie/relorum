import * as React from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { closeButtonClassName } from "@/components/ui/close-button";

// Thin wrapper around @base-ui/react/dialog, following the same
// wrap-primitive-with-cn() convention as input.tsx/button.tsx. Controlled
// only (every call site here already owns its own `open` boolean in state),
// so Dialog.Trigger is left unexported - add it if an uncontrolled call site
// ever needs it.
const Dialog = DialogPrimitive.Root;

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
  children,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Popup> & VariantProps<typeof dialogContentVariants>) {
  return (
    <DialogPrimitive.Portal>
      {/* pointer-events-auto: Vaul's drawer sets body.style.pointerEvents =
          "none" while a modal drawer is open (standard Radix Dialog
          behavior it inherits internally) - any dialog opened from inside
          the item detail sheet would otherwise inherit that "none" and be
          unclickable despite rendering on top. Explicitly re-asserting
          "auto" here breaks that inheritance regardless of what the drawer
          set on body. */}
      <div className="pointer-events-auto fixed inset-0 z-(--z-overlay-content) flex items-center justify-center p-4">
        <DialogPrimitive.Backdrop className="absolute inset-0 bg-background/70 backdrop-blur-sm transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0" />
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
  return (
    <DialogPrimitive.Title
      className={cn("text-subhead font-medium text-foreground", className)}
      {...props}
    />
  );
}

function DialogClose({ className, children, ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return (
    <DialogPrimitive.Close
      aria-label="Close"
      className={cn(closeButtonClassName, className)}
      {...props}
    >
      {children}
    </DialogPrimitive.Close>
  );
}

function DialogBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex max-h-[70vh] touch-pan-y flex-col gap-4 overflow-x-hidden overflow-y-auto",
        className,
      )}
      {...props}
    />
  );
}

export { Dialog, DialogContent, DialogHeader, DialogTitle, DialogClose, DialogBody };
