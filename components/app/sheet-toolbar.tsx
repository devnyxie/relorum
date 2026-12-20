"use client";

import { useState } from "react";
import { MoreHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

// Scroll state for a sheet body: the toolbar draws its hairline only once
// content has moved under it.
export function useScrolled() {
  const [scrolled, setScrolled] = useState(false);
  return { scrolled, onScroll: (e: React.UIEvent<HTMLElement>) => setScrolled(e.currentTarget.scrollTop > 4) };
}

// The sticky top bar every drawer shares: whatever identifies the sheet on the
// left, optional quick actions, a "more actions" menu (destructive actions live here, away from Close,
// so a mis-tap can't delete anything) and Close on the right.
export function SheetToolbar({
  scrolled,
  leading,
  actions,
  menu,
  onClose,
}: {
  scrolled: boolean;
  leading: React.ReactNode;
  actions?: React.ReactNode;
  menu?: React.ReactNode;
  onClose?: () => void;
}) {
  return (
    <header
      className={cn(
        "sticky top-0 z-10 flex min-h-16 shrink-0 items-center justify-between gap-2 border-b bg-surface/80 px-2.5 backdrop-blur-xl transition-[border-color]",
        scrolled ? "border-border" : "border-transparent",
      )}
    >
      <div className="flex min-w-0 items-center gap-1">{leading}</div>
      <div className="flex shrink-0 items-center gap-1">
        {actions}
        {menu && <MoreActionsMenu>{menu}</MoreActionsMenu>}
        {onClose && (
          <Button variant="ghost" size="icon-lg" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        )}
      </div>
    </header>
  );
}

export function MoreActionsMenu({ children }: { children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-lg" aria-label="More actions" />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}
