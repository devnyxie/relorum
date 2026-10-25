"use client";

import { cn } from "@/lib/utils";
import { useHasSidebar } from "@/lib/app-sidebar";
import { SidebarToggle } from "./sidebar-toggle";

// The pinned, translucent bar at the top of every app page. One fixed minimum
// height so switching pages never makes the header jump.
export function PageBar({ className, children }: { className?: string; children: React.ReactNode }) {
  const hasSidebar = useHasSidebar();
  return (
    <div
      className={cn(
        "flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface/80 px-6 py-2 backdrop-blur-xl",
        className,
      )}
    >
      {hasSidebar ? (
        <>
          <SidebarToggle className="-ml-2" />
          <div className="flex min-w-0 flex-1 items-center justify-between gap-3">{children}</div>
        </>
      ) : (
        children
      )}
    </div>
  );
}

export function PageTitle({ className, children }: { className?: string; children: React.ReactNode }) {
  return <h1 className={cn("text-headline font-medium tracking-tight text-foreground", className)}>{children}</h1>;
}

// Title, an optional muted detail beside it, page actions on the right.
export function PageHeader({
  title,
  detail,
  children,
}: {
  title: React.ReactNode;
  detail?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <PageBar>
      <div className="flex min-w-0 items-baseline gap-2">
        <PageTitle className="truncate">{title}</PageTitle>
        {detail && <span className="shrink-0 text-footnote tabular-nums text-muted-foreground">{detail}</span>}
      </div>
      {children && <div className="flex min-w-0 shrink-0 items-center gap-2">{children}</div>}
    </PageBar>
  );
}
