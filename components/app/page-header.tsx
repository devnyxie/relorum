"use client";

import Link from "next/link";
import { ChevronLeft, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { DESTINATIONS, type Page } from "@/lib/nav-items";
import { useNavHasTopBar, useNavLeading, useNavTrailing } from "./nav/nav-frame";
import { POP } from "./nav/page-motion";

// The pinned header at the top of every app page: a translucent bar, or plain
// when the navigation already draws one above it. One fixed minimum height so
// switching pages never makes the header jump.
// A page whose content is a centred `mx-auto max-w-* p-6` column names that
// width, so the bar lines up with the content instead of the window edges.
export type PageColumn = "2xl" | "5xl";
const COLUMN_INNER: Record<PageColumn, string> = { "2xl": "39rem", "5xl": "61rem" };

// `below` is a second row of controls in the same bar, where one won't fit.
export function PageBar({
  className,
  column,
  below,
  children,
}: {
  className?: string;
  column?: PageColumn;
  below?: React.ReactNode;
  children: React.ReactNode;
}) {
  const Leading = useNavLeading();
  const Trailing = useNavTrailing();
  const underTopBar = useNavHasTopBar();
  const chrome = !underTopBar && "border-b border-border bg-surface/80";
  const row = cn("min-h-14 shrink-0 gap-3 px-6 py-2", !below && [chrome, className]);
  const content = (
    <>
      {children}
      {Trailing && <Trailing />}
    </>
  );

  const bar = column ? (
    <div className={cn("grid items-center", row, "gap-x-0")} style={{ gridTemplateColumns: `minmax(min-content, 1fr) minmax(0, ${COLUMN_INNER[column]}) 1fr` }}>
      <div className="flex">{Leading && <Leading className="mr-1 -ml-2" />}</div>
      <div className="flex min-w-0 items-center justify-between gap-3">{content}</div>
    </div>
  ) : (
    <div className={cn("flex items-center justify-between", row)}>
      {Leading ? (
        <>
          <Leading className="-ml-2" />
          <div className="flex min-w-0 flex-1 items-center justify-between gap-3">{content}</div>
        </>
      ) : (
        content
      )}
    </div>
  );

  if (!below) return bar;
  return (
    <div className={cn("shrink-0", chrome, className)}>
      {bar}
      <div className="flex items-center justify-between gap-2 px-4 pb-3">{below}</div>
    </div>
  );
}

export function PageTitle({ className, children }: { className?: string; children: React.ReactNode }) {
  return <h1 className={cn("text-headline font-medium tracking-tight text-foreground", className)}>{children}</h1>;
}

// A title that leads back to the page above it, at phone width.
export function BackTitle({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} transitionTypes={POP} className="-ml-1.5 flex items-center gap-0.5">
      <ChevronLeft className="size-5.5 text-foreground" strokeWidth={2.5} aria-hidden />
      {children}
    </Link>
  );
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

// A page's own add, last in its header's actions on every page that has one.
// The nav's add is global, and phones have none.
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
