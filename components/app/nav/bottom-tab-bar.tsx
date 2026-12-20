"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV, SETTINGS_LINK, pageForPathname } from "@/lib/nav-items";
import { cn } from "@/lib/utils";

// Every real destination gets an equal-weight tab - Home, Tracked, Calendar,
// Expenses, Settings, exactly HIG's 5-tab budget. Add-item isn't one of
// them: it's an occasional action, not a destination you reach for as
// often as the others, so it doesn't deserve the loudest spot on the
// screen (a permanently-raised center button is a camera-shutter/social-
// posting convention - this isn't that kind of app). It lives as a header
// button on the Tracked page instead (see items-view.tsx), the same way
// Reminders/Notes put "+" in the relevant list's own nav bar rather than
// in the tab bar. Search/⌘K is intentionally not represented here either;
// it stays desktop-only.
const TABS = [...NAV.filter((item) => !item.sidebarOnly), SETTINGS_LINK];

// Phone-width replacement for the desktop navigation layouts - translucent,
// safe-area-padded.
export function BottomTabBar() {
  const currentPage = pageForPathname(usePathname());
  return (
    <nav
      className="relative z-(--z-nav) flex shrink-0 items-stretch justify-around border-t border-border bg-surface/80 backdrop-blur-xl"
      style={{ paddingBottom: "var(--safe-area-bottom)" }}
    >
      {TABS.map((item) => (
        <TabLink key={item.key} item={item} active={currentPage === item.key} />
      ))}
    </nav>
  );
}

function TabLink({
  item,
  active,
}: {
  item: { label: string; icon: (typeof NAV)[number]["icon"]; href: string };
  active: boolean;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex w-full flex-col items-center justify-center gap-0.5 py-2.5 text-caption2 transition-colors",
        active ? "text-foreground" : "text-muted-foreground",
      )}
    >
      <Icon className="h-5 w-5" />
      {item.label}
    </Link>
  );
}
