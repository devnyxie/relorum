"use client";

import Link from "next/link";
import { ChevronsUpDown } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { SETTINGS_SECTIONS, settingsHref } from "@/lib/settings-sections";
import { useWhatsNew } from "@/lib/use-whats-new";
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
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { PersonAvatar, personName } from "@/components/app/person-avatar";
import { useAccountActions, type AccountAction } from "./account-actions";

const ACCOUNT = SETTINGS_SECTIONS.find((s) => s.slug === "account")!;

// The user's picture, dotted while a release's notes are unread.
export function AccountAvatar({ size }: { size?: "sm" | "default" }) {
  const { user } = useAuth();
  const { unseen } = useWhatsNew();
  if (!user) return null;
  return (
    <span className="relative flex shrink-0">
      <PersonAvatar person={user} size={size} />
      {unseen && <span aria-hidden className="absolute top-0 right-0 size-2 rounded-full bg-accent ring-2 ring-surface" />}
    </span>
  );
}

function AccountMenu({
  trigger,
  ...placement
}: { trigger: React.ReactNode } & Pick<React.ComponentProps<typeof DropdownMenuContent>, "side" | "align" | "sideOffset">) {
  const { user } = useAuth();
  const { actions, dialog } = useAccountActions();
  if (!user) return null;
  return (
    <>
      {dialog}
      <DropdownMenu>
        {trigger}
        <DropdownMenuContent {...placement}>
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex flex-col gap-0.5">
              <span className="truncate text-sm font-medium text-foreground">{personName(user)}</span>
              <span className="truncate text-caption font-normal text-muted-foreground">{user.email}</span>
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLinkItem render={<Link href={settingsHref(ACCOUNT.slug)} />}>
            <ACCOUNT.icon />
            {ACCOUNT.label}
          </DropdownMenuLinkItem>
          {actions.filter((a) => a.group).map((a) => <ActionItem key={a.id} action={a} />)}
          <DropdownMenuSeparator />
          {actions.filter((a) => !a.group).map((a) => <ActionItem key={a.id} action={a} />)}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function ActionItem({ action: { label, icon: Icon, run, dot, disabled, leaves } }: { action: AccountAction }) {
  return (
    <DropdownMenuItem onClick={run} disabled={disabled} className={leaves ? "text-destructive-soft focus:text-destructive-soft" : undefined}>
      <Icon />
      {label}
      {dot && <span aria-hidden className="ml-auto size-2 rounded-full bg-accent" />}
    </DropdownMenuItem>
  );
}

export function TopBarAccount() {
  return (
    <AccountMenu
      align="end"
      sideOffset={8}
      trigger={
        <DropdownMenuTrigger
          aria-label="Profile"
          className="rounded-full outline-none transition-opacity hover:opacity-85 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <AccountAvatar />
        </DropdownMenuTrigger>
      }
    />
  );
}

export function SidebarAccount() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <AccountMenu
          side="top"
          sideOffset={8}
          trigger={
            <DropdownMenuTrigger
              render={
                <SidebarMenuButton
                  aria-label="Profile"
                  className="h-10 group-data-[collapsible=icon]:p-1! data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground"
                />
              }
            >
              <AccountAvatar size="sm" />
              <span className="flex-1 truncate">{personName(user)}</span>
              <ChevronsUpDown className="text-faint" />
            </DropdownMenuTrigger>
          }
        />
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
