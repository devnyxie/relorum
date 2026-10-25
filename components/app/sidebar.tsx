"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus, Command, PinOff } from "lucide-react";
import { type Item } from "@/lib/domain";
import { useTrackedGroup } from "@/lib/tracked-sidebar";
import { NAV, SETTINGS_LINK, settingsHref, settingsSectionsFor, type Page } from "@/lib/nav-items";
import { useAuth } from "@/lib/auth-context";
import { useNavGroupOpen } from "@/lib/use-nav-group-open";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { IconTooltip, TooltipProvider } from "@/components/ui/tooltip";
import { SidebarNavGroup, type NavChild } from "./sidebar-nav-group";
import { SidebarReleaseNotes } from "./sidebar-release-notes";
import { ItemIcon } from "./item-icon";

export type { Page };

export function AppSidebar({
  items,
  currentPage,
  activeItem,
  onAdd,
  onOpenPalette,
  onUnpin,
}: {
  items: Item[];
  currentPage: Page;
  activeItem: Item | null;
  onAdd: () => void;
  onOpenPalette: () => void;
  onUnpin: (id: string) => void;
}) {
  const tracked = useTrackedGroup(items, currentPage);
  const [settingsOpen, setSettingsOpen] = useNavGroupOpen(currentPage, "settings");
  const { user } = useAuth();
  const pathname = usePathname();

  const trackedSections = withTrailing(
    [
      tracked.pinned.map((item) =>
        itemChild(
          item,
          activeItem,
          <IconTooltip
            label="Unpin"
            onClick={() => onUnpin(item.id)}
            className="flex size-6 items-center justify-center rounded text-faint transition-colors hover:bg-sidebar-accent hover:text-foreground"
          >
            <PinOff className="h-3.5 w-3.5" />
          </IconTooltip>,
        ),
      ),
      tracked.recent.map((item) => itemChild(item, activeItem)),
    ],
    { key: "show-all", href: "/tracked", label: "Show all", active: false, subtle: true },
  );

  const settingsSections = [
    settingsSectionsFor(!!user?.is_admin).map(({ slug, label, icon: Icon }) => ({
      key: slug,
      href: settingsHref(slug),
      label,
      icon: <Icon className="size-4 shrink-0" />,
      active: pathname.startsWith(settingsHref(slug)),
    })),
  ];

  return (
    <TooltipProvider delay={300}>
      <Sidebar collapsible="icon">
        <SidebarHeader className="gap-3 overflow-hidden pt-3">
          <div className="flex h-8 items-center gap-2 px-1">
            <img src="/icon-light.svg" alt="" className="size-6 shrink-0" />
            <span className="whitespace-nowrap text-base font-medium tracking-tight text-muted-foreground transition-opacity duration-200 group-data-[collapsible=icon]:opacity-0">
              Relorum
            </span>
          </div>
          <QuickActions onAdd={onAdd} onOpenPalette={onOpenPalette} />
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarMenu className="gap-0.5">
              {NAV.map(({ key, label, icon: Icon, href }) =>
                key === "tracked" ? (
                  <SidebarNavGroup
                    key={key}
                    href={href}
                    label={label}
                    icon={Icon}
                    // An open item is the true current page - Tracked itself
                    // reads as active only down to that drill-in.
                    active={currentPage === "tracked" && !activeItem}
                    current={currentPage === "tracked"}
                    open={tracked.open}
                    onOpenChange={tracked.setOpen}
                    sections={trackedSections}
                  />
                ) : (
                  <SidebarMenuItem key={key}>
                    <SidebarMenuButton
                      isActive={currentPage === key}
                      tooltip={label}
                      render={<Link href={href} aria-current={currentPage === key ? "page" : undefined} />}
                    >
                      <Icon />
                      <span>{label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ),
              )}
              <SidebarNavGroup
                href={SETTINGS_LINK.href}
                label={SETTINGS_LINK.label}
                icon={SETTINGS_LINK.icon}
                active={false}
                current={currentPage === "settings"}
                open={settingsOpen}
                onOpenChange={setSettingsOpen}
                sections={settingsSections}
              />
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="overflow-hidden border-t border-sidebar-border">
          <SidebarReleaseNotes />
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
    </TooltipProvider>
  );
}

// Search + add, right below the brand so neither needs a scroll past the nav.
function QuickActions({ onAdd, onOpenPalette }: { onAdd: () => void; onOpenPalette: () => void }) {
  const { state } = useSidebar();
  const addClass =
    "bg-accent text-accent-foreground hover:bg-accent/90 hover:text-accent-foreground active:bg-accent active:text-accent-foreground";

  if (state === "collapsed") {
    return (
      <SidebarMenu className="gap-1">
        <SidebarMenuItem>
          <SidebarMenuButton tooltip="Search (⌘K)" onClick={onOpenPalette}>
            <Command />
            <span>Search</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
        <SidebarMenuItem>
          <SidebarMenuButton tooltip="Add item" onClick={onAdd} className={addClass}>
            <Plus />
            <span>Add item</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onOpenPalette}
        className="flex h-8 min-w-0 flex-1 items-center justify-between whitespace-nowrap rounded-md border border-sidebar-border px-2.5 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
      >
        <span className="flex items-center gap-1.5">
          <Command className="h-3.5 w-3.5" />
          Search
        </span>
        <span className="rounded border border-sidebar-border px-1 text-caption2 text-faint">⌘K</span>
      </button>
      <button
        type="button"
        onClick={onAdd}
        aria-label="Add item"
        className={`flex size-8 shrink-0 items-center justify-center rounded-md transition-colors ${addClass}`}
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

function itemChild(item: Item, activeItem: Item | null, action?: React.ReactNode): NavChild {
  return {
    key: item.id,
    href: `/tracked/${item.id}`,
    label: item.name,
    icon: <ItemIcon item={item} size="sm" />,
    active: activeItem?.id === item.id,
    action,
  };
}

// Drops empty sections, then hangs `trailing` off the last one.
function withTrailing(sections: NavChild[][], trailing: NavChild): NavChild[][] {
  const kept = sections.filter((s) => s.length > 0);
  if (kept.length === 0) return [[trailing]];
  return [...kept.slice(0, -1), [...kept.at(-1)!, trailing]];
}
