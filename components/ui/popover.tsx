import * as React from "react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";

import { cn } from "@/lib/utils";

// Thin wrapper around @base-ui/react/popover, following the same
// wrap-primitive-with-cn() convention as dialog.tsx/tooltip.tsx. Used for
// the filter bar's category/date/amount controls - a lighter-weight
// overlay than Dialog (no backdrop, dismisses on outside click).
const Popover = PopoverPrimitive.Root;
const PopoverTrigger = PopoverPrimitive.Trigger;

function PopoverContent({
  className,
  sideOffset = 6,
  align = "start",
  anchor,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Popup> &
  Pick<React.ComponentProps<typeof PopoverPrimitive.Positioner>, "sideOffset" | "align" | "anchor">) {
  return (
    <PopoverPrimitive.Portal>
      {/* pointer-events-auto: without this, a popover opened from inside a
          Dialog/Drawer that's set body.style.pointerEvents = "none" for its
          own modal behavior inherits that "none" - it renders on top but is
          fully inert. Same fix as dialog.tsx's DialogContent.
          z-(--z-popover) belongs on the Positioner, not the Popup: Base UI
          applies the actual `position: fixed` (for floating-ui anchoring) to
          the Positioner, while the Popup underneath it computes as
          `position: static` - z-index has no effect on a statically
          positioned element, so putting the token there silently did
          nothing and let a dialog's own (fixed + explicit z-index) content
          win the stacking comparison instead. */}
      <PopoverPrimitive.Positioner
        sideOffset={sideOffset}
        align={align}
        anchor={anchor}
        className="pointer-events-auto z-(--z-popover)"
      >
        <PopoverPrimitive.Popup
          data-slot="popover-content"
          className={cn(
            "w-64 rounded-lg border border-border bg-popover p-3 text-foreground shadow-(--shadow-elevated) outline-none duration-100 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0",
            className,
          )}
          {...props}
        />
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  );
}

export { Popover, PopoverTrigger, PopoverContent };
