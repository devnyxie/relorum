"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { DESTINATIONS, type Page } from "@/lib/nav-items";
import { useNavHasTopBar, useNavLeading } from "./nav/nav-frame";

// The pinned header at the top of every app page: a translucent bar, or plain
// when the navigation already draws one above it. One fixed minimum height so
// switching pages never makes the header jump.
// A page whose content is a centred `mx-auto max-w-* p-6` column names that
// width, so the bar lines up with the content instead of the window edges.
export type PageColumn = "2xl" | "5xl";
const COLUMN_INNER: Record<PageColumn, string> = { "2xl": "39rem", "5xl": "61rem" };

export function PageBar({ className, column, children }: { className?: string; column?: PageColumn; children: React.ReactNode }) {
  const Leading = useNavLeading();
  const underTopBar = useNavHasTopBar();
  const bar = cn("min-h-14 shrink-0 gap-3 px-6 py-2", !underTopBar && "border-b border-border bg-surface/80", className);
  if (column) {
    return (
      <div className={cn("grid items-center", bar, "gap-x-0")} style={{ gridTemplateColumns: `1fr minmax(0, ${COLUMN_INNER[column]}) 1fr` }}>
        <div className="flex min-w-0">{Leading && <Leading className="-ml-2" />}</div>
        <div className="flex min-w-0 items-center justify-between gap-3">{children}</div>
      </div>
    );
  }
  return (
    <div className={cn("flex items-center justify-between", bar)}>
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
  column,
  children,
  ...heading
}: ({ title: React.ReactNode; section?: never } | { section: Page; title?: never }) & {
  detail?: React.ReactNode;
  column?: PageColumn;
  children?: React.ReactNode;
}) {
  const underTopBar = useNavHasTopBar();
  const actions = children && <div className="ml-auto flex min-w-0 shrink-0 items-center gap-2">{children}</div>;

  if (heading.section && underTopBar) return actions ? <PageBar column={column}>{actions}</PageBar> : null;

  const title = heading.section ? DESTINATIONS.find((d) => d.key === heading.section)!.label : heading.title;
  return (
    <PageBar column={column}>
      <div className="flex min-w-0 items-baseline gap-2">
        <PageTitle className="truncate">{title}</PageTitle>
        {detail && <span className="shrink-0 text-footnote tabular-nums text-muted-foreground">{detail}</span>}
      </div>
      {actions}
    </PageBar>
  );
}

// A page's own add, at the top of its content. The nav's add is global, and
// phones have none.
export function PageAddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <IconTooltip
      label={label}
      side="bottom"
      onClick={onClick}
      render={<Button size="icon-lg" aria-label={label} className="shrink-0 rounded-full" />}
    >
      <Plus className="size-4" />
    </IconTooltip>
  );
}
