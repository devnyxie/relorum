"use client";

import Link from "next/link";
import { Command, LogOut, Plus, Sparkles, User } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { settingsHref } from "@/lib/nav-items";
import { useSignOut } from "@/lib/use-sign-out";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { IconTooltip } from "@/components/ui/tooltip";
import { useReleaseNotes } from "./release-notes";

export const ACCENT_BUTTON =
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

export function AddButton({ onClick }: { onClick: () => void }) {
  return (
    <IconTooltip
      label="Add item"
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

export function NavSectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-2 pt-4 pb-1 text-caption2 font-medium tracking-wide text-faint uppercase">
      {children}
    </p>
  );
}

function initials(first: string, last: string, email: string): string {
  const letters = `${first.trim().charAt(0)}${last.trim().charAt(0)}`;
  return (letters || email.charAt(0)).toUpperCase();
}

export function UserAvatar({
  size,
  className,
}: {
  size?: "default" | "lg";
  className?: string;
}) {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <Avatar size={size} className={className}>
      <AvatarFallback
        className={cn(
          "font-medium",
          size === "lg" ? "text-callout" : "text-caption",
        )}
      >
        {initials(user.first_name, user.last_name, user.email)}
      </AvatarFallback>
    </Avatar>
  );
}

// The account, the changelog and signing out behind the user's avatar.
export function ProfileMenu() {
  const { user } = useAuth();
  const notes = useReleaseNotes();
  const { signOut, signingOut } = useSignOut();
  if (!user) return null;
  const name = `${user.first_name} ${user.last_name}`.trim();
  return (
    <>
      {notes.dialog}
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Profile"
          className="relative rounded-full outline-none transition-opacity hover:opacity-85 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <UserAvatar />
          {notes.unseen && (
            <span
              aria-hidden
              className="absolute top-0 right-0 size-2 rounded-full bg-accent ring-2 ring-surface"
            />
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} className="min-w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex flex-col gap-0.5">
              {name && (
                <span className="truncate text-sm font-medium text-foreground">
                  {name}
                </span>
              )}
              <span className="truncate text-caption font-normal text-muted-foreground">
                {user.email}
              </span>
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLinkItem
            render={<Link href={settingsHref("account")} />}
          >
            <User />
            Account
          </DropdownMenuLinkItem>
          <DropdownMenuItem onClick={notes.show}>
            <Sparkles />
            {notes.label}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={signOut} disabled={signingOut}>
            <LogOut />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
