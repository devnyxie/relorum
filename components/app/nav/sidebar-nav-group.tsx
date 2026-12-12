"use client";

import { Fragment, useId } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type NavChild = {
  key: string;
  href: string;
  label: string;
  icon?: React.ReactNode;
  active: boolean;
  // Hover action in the expanded tree; the flyout has no room for one.
  action?: React.ReactNode;
  subtle?: boolean;
};

type GroupProps = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  // The row itself is the current page.
  active: boolean;
  // The current page is the row or one of its children.
  current: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Rendered with a divider between each.
  sections: NavChild[][];
};

// A nav row with children. Expanded, they fold open beneath it; collapsed to
// the icon rail, they open in a flyout beside it - one list feeds both.
export function SidebarNavGroup(props: GroupProps) {
  const { state } = useSidebar();
  return state === "collapsed" ? <GroupFlyout {...props} /> : <GroupTree {...props} />;
}

function GroupTree({ href, label, icon: Icon, active, open, onOpenChange, sections }: GroupProps) {
  const childrenId = useId();
  const lastKey = sections.at(-1)?.at(-1)?.key;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        render={<Link href={href} aria-current={active ? "page" : undefined} onClick={() => onOpenChange(true)} />}
      >
        <Icon />
        <span>{label}</span>
      </SidebarMenuButton>
      <SidebarMenuAction
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        aria-controls={childrenId}
        aria-label={open ? `Collapse ${label}` : `Expand ${label}`}
        className="text-faint"
      >
        <ChevronRight
          className={cn(
            "transition-transform duration-200 ease-out motion-reduce:transition-none",
            open && "rotate-90",
          )}
        />
      </SidebarMenuAction>
      {/* 0fr -> 1fr animates to the content's natural height without measuring it. */}
      <div
        id={childrenId}
        inert={!open}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
      >
        <ul className="min-h-0 overflow-hidden">
          {sections.map((section, i) => (
            <Fragment key={i}>
              {i > 0 && <TreeDivider />}
              {section.map((child) => (
                <TreeItem key={child.key} child={child} last={child.key === lastKey} />
              ))}
            </Fragment>
          ))}
        </ul>
      </div>
    </SidebarMenuItem>
  );
}

function GroupFlyout({ label, icon: Icon, current, sections }: GroupProps) {
  return (
    <SidebarMenuItem>
      <DropdownMenu>
        <DropdownMenuTrigger
          openOnHover
          delay={80}
          closeDelay={120}
          render={
            <SidebarMenuButton
              isActive={current}
              aria-label={label}
              className="data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground"
            />
          }
        >
          <Icon />
          <span>{label}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="start" sideOffset={12} className="min-w-52">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{label}</DropdownMenuLabel>
            {sections.map((section, i) => (
              <Fragment key={i}>
                {i > 0 && <DropdownMenuSeparator />}
                {section.map((child) => (
                  <DropdownMenuLinkItem
                    key={child.key}
                    render={<Link href={child.href} aria-current={child.active ? "page" : undefined} />}
                    className={cn(
                      child.active && "font-medium text-foreground",
                      child.subtle && "text-muted-foreground",
                    )}
                  >
                    {child.icon}
                    <span className="truncate">{child.label}</span>
                  </DropdownMenuLinkItem>
                ))}
              </Fragment>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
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
        className="absolute left-3.75 top-0 h-4.5 w-2.5 rounded-bl-md border-b border-l border-sidebar-border"
      />
    );
  }
  return (
    <>
      <span aria-hidden className="absolute inset-y-0 left-3.75 border-l border-sidebar-border" />
      <span aria-hidden className="absolute left-4 top-4.5 w-2.25 -translate-y-px border-b border-sidebar-border" />
    </>
  );
}

function TreeItem({ child, last }: { child: NavChild; last: boolean }) {
  return (
    <li className="group/tree relative pt-0.5 pl-6.25">
      <TreeConnector last={last} />
      <Link
        href={child.href}
        aria-current={child.active ? "page" : undefined}
        className={cn(
          "flex h-8 items-center gap-2 rounded-md pl-1.5 pr-2.5 text-sm transition-colors",
          child.action && "group-hover/tree:pr-8 group-focus-within/tree:pr-8",
          child.active
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
        )}
      >
        {child.icon}
        <span className={cn("truncate", child.subtle && "pl-0.5 text-xs text-faint")}>{child.label}</span>
      </Link>
      {child.action && (
        <div className="absolute right-1 top-1.5 opacity-0 transition-opacity group-hover/tree:opacity-100 group-focus-within/tree:opacity-100">
          {child.action}
        </div>
      )}
    </li>
  );
}

// The rail runs through it uninterrupted.
function TreeDivider() {
  return (
    <li aria-hidden className="relative h-2.25 pl-6.25">
      <span className="absolute inset-y-0 left-3.75 border-l border-sidebar-border" />
      <span className="absolute left-7.75 right-2.5 top-1 border-b border-sidebar-border" />
    </li>
  );
}
