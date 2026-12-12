"use client";

import { cn } from "@/lib/utils";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

// Leads every page's top bar, so it sits in the same spot whether the
// sidebar is open or not.
export function SidebarToggle({ className }: { className?: string }) {
  const { open } = useSidebar();
  return (
    <div className={cn("flex shrink-0 items-center gap-2", className)}>
      <Tooltip>
        <TooltipTrigger
          render={<SidebarTrigger aria-expanded={open} className="text-muted-foreground hover:text-foreground" />}
        />
        <TooltipContent side="bottom">
          {open ? "Collapse sidebar" : "Expand sidebar"}
          <span className="ml-2 text-faint">⌘B</span>
        </TooltipContent>
      </Tooltip>
      <Separator orientation="vertical" className="data-vertical:h-4 data-vertical:self-center" />
    </div>
  );
}
