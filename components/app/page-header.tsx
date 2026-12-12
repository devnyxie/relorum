"use client";

import { cn } from "@/lib/utils";
import { DESTINATIONS, type Page } from "@/lib/nav-items";
import { useNavHasTopBar, useNavLeading } from "./nav/nav-frame";

// The pinned header at the top of every app page: a translucent bar, or plain
// when the navigation already draws one above it. One fixed minimum height so
// switching pages never makes the header jump.
export function PageBar({ className, children }: { className?: string; children: React.ReactNode }) {
  const Leading = useNavLeading();
  const underTopBar = useNavHasTopBar();
  return (
    <div
      className={cn(
        "flex min-h-14 shrink-0 items-center justify-between gap-3 px-6 py-2",
        !underTopBar && "border-b border-border bg-surface/80 backdrop-blur-xl",
        className,
      )}
    >
      {Leading ? (
        <>
          <Leading className="-ml-2" />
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

// Title, an optional muted detail beside it, page actions on the right. A
// header for a top-level destination takes `section` and its nav label as
// the title, which a top bar already shows - there it keeps only the actions.
export function PageHeader({
  detail,
  children,
  ...heading
}: ({ title: React.ReactNode; section?: never } | { section: Page; title?: never }) & {
  detail?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const underTopBar = useNavHasTopBar();
  const actions = children && <div className="ml-auto flex min-w-0 shrink-0 items-center gap-2">{children}</div>;

  if (heading.section && underTopBar) return actions ? <PageBar>{actions}</PageBar> : null;

  const title = heading.section ? DESTINATIONS.find((d) => d.key === heading.section)!.label : heading.title;
  return (
    <PageBar>
      <div className="flex min-w-0 items-baseline gap-2">
        <PageTitle className="truncate">{title}</PageTitle>
        {detail && <span className="shrink-0 text-footnote tabular-nums text-muted-foreground">{detail}</span>}
      </div>
      {actions}
    </PageBar>
  );
}
