"use client";

import { useId } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

// A nav row whose children fold open beneath it. The label navigates; the
// chevron only folds, so the children can be peeked at from anywhere.
export function SidebarNavGroup({
  href,
  label,
  icon: Icon,
  active,
  open,
  onOpenChange,
  children,
}: {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const childrenId = useId();
  return (
    <div>
      <div
        className={cn(
          "group/row flex items-center rounded-md transition-colors",
          active
            ? "bg-raised text-foreground"
            : "text-muted-foreground hover:bg-raised/60 hover:text-foreground",
        )}
      >
        <Link
          href={href}
          aria-current={active ? "page" : undefined}
          onClick={() => onOpenChange(true)}
          className="flex flex-1 items-center gap-2.5 py-1.5 pl-2.5 text-sm"
        >
          <Icon className="h-4 w-4" />
          {label}
        </Link>
        <button
          type="button"
          onClick={() => onOpenChange(!open)}
          aria-expanded={open}
          aria-controls={childrenId}
          aria-label={open ? `Collapse ${label}` : `Expand ${label}`}
          className="mr-1 flex size-6 items-center justify-center rounded text-faint transition-colors hover:bg-raised hover:text-foreground"
        >
          <ChevronRight
            className={cn(
              "h-3.5 w-3.5 transition-transform duration-200 ease-out motion-reduce:transition-none",
              open && "rotate-90",
            )}
          />
        </button>
      </div>
      {/* 0fr -> 1fr animates to the content's natural height without measuring it. */}
      <div
        id={childrenId}
        inert={!open}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
      >
        <ul className="min-h-0 overflow-hidden">{children}</ul>
      </div>
    </div>
  );
}

// --border is translucent, so overlapping strokes stack into brighter
// seams. Every connector pixel is drawn exactly once: rows above the last
// carry the rail plus a tick starting just right of it; the last carries
// only the rounded elbow.
function TreeConnector({ last }: { last: boolean }) {
  if (last) {
    return (
      <span
        aria-hidden
        className="absolute left-4.25 top-0 h-4.5 w-2.5 rounded-bl-md border-b border-l border-border"
      />
    );
  }
  return (
    <>
      <span aria-hidden className="absolute inset-y-0 left-4.25 border-l border-border" />
      <span aria-hidden className="absolute left-4.5 top-4.5 w-2.25 -translate-y-px border-b border-border" />
    </>
  );
}

// One child row, hung off the group's tree rail.
export function SidebarTreeItem({
  href,
  active,
  last,
  action,
  children,
}: {
  href: string;
  active: boolean;
  last: boolean;
  // Revealed on hover/focus; a sibling of the link, never nested in it.
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <li className="group/tree relative pt-0.5 pl-6.75">
      <TreeConnector last={last} />
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex h-8 items-center gap-2 rounded-md pl-1.5 pr-2.5 text-sm transition-colors",
          action && "group-hover/tree:pr-8 group-focus-within/tree:pr-8",
          active
            ? "bg-raised text-foreground"
            : "text-muted-foreground hover:bg-raised/60 hover:text-foreground",
        )}
      >
        {children}
      </Link>
      {action && (
        <div className="absolute right-1 top-1.5 opacity-0 transition-opacity group-hover/tree:opacity-100 group-focus-within/tree:opacity-100">
          {action}
        </div>
      )}
    </li>
  );
}

// Separates groups of children; the rail runs through it uninterrupted.
export function SidebarTreeDivider() {
  return (
    <li aria-hidden className="relative h-2.25 pl-6.75">
      <span className="absolute inset-y-0 left-4.25 border-l border-border" />
      <span className="absolute left-8.25 right-2.5 top-1 border-b border-border" />
    </li>
  );
}
