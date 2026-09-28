import * as React from "react";
import { Switch as SwitchPrimitive } from "@base-ui/react/switch";

import { cn } from "@/lib/utils";

// Thin wrapper around @base-ui/react/switch, following the same
// wrap-primitive-with-cn() convention as checkbox.tsx/dialog.tsx - the real
// iOS toggle for an on/off setting a user flips directly (auto-save,
// notifications), as opposed to checkbox.tsx's tick-a-box-in-a-list use.
function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "relative inline-flex h-[26px] w-[44px] shrink-0 items-center rounded-full border border-transparent bg-foreground/15 transition-colors data-[checked]:bg-accent",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="block size-[22px] translate-x-0.5 rounded-full bg-white shadow-sm transition-transform duration-150 data-[checked]:translate-x-[19px]" />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
