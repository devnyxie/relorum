"use client";

import Link from "next/link";
import { Command, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { IconTooltip } from "@/components/ui/tooltip";

const ACCENT_BUTTON =
  "bg-accent text-accent-foreground transition-colors hover:bg-accent/90 active:bg-accent";

export function BrandMark({
  withName = false,
  className,
}: {
  withName?: boolean;
  className?: string;
}) {
  return (
    <Link
      href="/"
      aria-label="Relorum home"
      className={cn("flex shrink-0 items-center gap-2", className)}
    >
      <img src="/icon-light.svg" alt="" className="size-6" />
      {withName && (
        <span className="text-base font-medium tracking-tight text-muted-foreground">
          Relorum
        </span>
      )}
    </Link>
  );
}

export function SearchField({
  onClick,
  className,
}: {
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-8 items-center justify-between gap-3 rounded-md border border-border px-2.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
        className,
      )}
    >
      <span className="flex items-center gap-1.5">
        <Command className="size-3.5" />
        Search
      </span>
      <span className="rounded border border-border px-1 text-caption2 text-faint">
        ⌘K
      </span>
    </button>
  );
}

export function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <IconTooltip
      label={label}
      side="bottom"
      onClick={onClick}
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-md",
        ACCENT_BUTTON,
      )}
    >
      <Plus className="size-4" />
    </IconTooltip>
  );
}

// A list row for the layouts that list destinations in a column.
export function NavRow({
  href,
  label,
  icon,
  active,
  onNavigate,
  action,
}: {
  href: string;
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onNavigate?: () => void;
  action?: React.ReactNode;
}) {
  return (
    <li className="group/row relative">
      <Link
        href={href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex h-8 items-center gap-2.5 rounded-md px-2 text-sm transition-colors",
          action && "group-hover/row:pr-8 group-focus-within/row:pr-8",
          active
            ? "bg-muted font-medium text-foreground"
            : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
        )}
      >
        {icon}
        <span className="truncate">{label}</span>
      </Link>
      {action && (
        <div className="absolute right-1 top-1 opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100">
          {action}
        </div>
      )}
    </li>
  );
}
