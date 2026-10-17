"use client";

import { useState } from "react";
import { MoreHorizontal, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { cn } from "@/lib/utils";

export type MenuAction = {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  badge?: string;
};

// A "⋯" button: a dropdown with a mouse, an action sheet of large rows on a
// phone. Destructive actions are kept last, behind a separator.
export function ActionMenu({ title, actions }: { title: string; actions: MenuAction[] }) {
  const isDesktop = useIsDesktop();
  const [sheetOpen, setSheetOpen] = useState(false);
  const regular = actions.filter((a) => !a.destructive);
  const destructive = actions.filter((a) => a.destructive);
  const trigger = <Button variant="ghost" size="icon-sm" aria-label={`More for ${title}`} />;

  if (isDesktop) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger render={trigger}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {regular.map((a) => (
            <DropdownMenuItem key={a.label} onClick={a.onSelect} disabled={a.disabled}>
              <a.icon />
              {a.label}
              {a.badge && <span className="ml-auto text-caption2 text-faint">{a.badge}</span>}
            </DropdownMenuItem>
          ))}
          {destructive.length > 0 && regular.length > 0 && <DropdownMenuSeparator />}
          {destructive.map((a) => (
            <DropdownMenuItem key={a.label} variant="destructive" onClick={a.onSelect} disabled={a.disabled}>
              <a.icon />
              {a.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  const run = (action: MenuAction) => {
    setSheetOpen(false);
    action.onSelect();
  };

  return (
    <>
      <Button variant="ghost" size="icon-sm" aria-label={`More for ${title}`} onClick={() => setSheetOpen(true)}>
        <MoreHorizontal />
      </Button>
      <Dialog open={sheetOpen} onOpenChange={setSheetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <SheetGroup actions={regular} onRun={run} />
            <SheetGroup actions={destructive} onRun={run} />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function SheetGroup({ actions, onRun }: { actions: MenuAction[]; onRun: (action: MenuAction) => void }) {
  if (actions.length === 0) return null;
  return (
    <ul className="flex flex-col divide-y divide-border/60 overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      {actions.map((a) => (
        <li key={a.label}>
          <button
            type="button"
            disabled={a.disabled}
            onClick={() => onRun(a)}
            className={cn(
              "flex min-h-12 w-full items-center gap-3 px-4 text-left text-callout outline-none transition-colors active:bg-raised disabled:opacity-50",
              a.destructive ? "text-destructive" : "text-foreground",
            )}
          >
            <a.icon className="size-4.5 shrink-0" aria-hidden />
            <span className="flex-1">{a.label}</span>
            {a.badge && <span className="text-caption text-faint">{a.badge}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
