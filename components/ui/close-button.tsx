import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

// Shared visual treatment for "close this panel" affordances - a
// persistently visible circular chip (not just a hover-only color shift,
// which reads as invisible until you happen to mouse over it) sized for a
// real touch target. Used directly by non-Dialog surfaces (item-detail-body,
// log-event-modal) and shared with components/ui/dialog.tsx's DialogClose
// so every "X" in the app looks and behaves the same.
export const closeButtonClassName =
  "flex size-8 shrink-0 items-center justify-center rounded-full bg-muted/60 text-muted-foreground transition-colors hover:bg-raised hover:text-foreground";

export function CloseButton({
  className,
  "aria-label": ariaLabel = "Close",
  ...props
}: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      className={cn(closeButtonClassName, className)}
      {...props}
    >
      <X className="h-4 w-4" />
    </button>
  );
}
