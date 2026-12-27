"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCurrentTab } from "@/lib/current-tab";
import { NAV, SETTINGS_LINK, type NavItem } from "@/lib/nav-items";
import { cn } from "@/lib/utils";
import { POP } from "./page-motion";

// Phone-width replacement for the desktop navigation layouts. Everyday
// destinations only: Settings sits behind the avatar in page headers,
// and adding is a button on the page it adds to.
export function BottomTabBar() {
  const currentTab = useCurrentTab();
  const inSettings = usePathname().startsWith(SETTINGS_LINK.href);
  return (
    <nav
      className="relative z-(--z-nav) flex shrink-0 items-stretch justify-around border-t border-border bg-surface/80 backdrop-blur-xl"
      style={{ paddingBottom: "var(--safe-area-bottom)" }}
    >
      {NAV.map((item) => (
        <TabLink key={item.key} item={item} active={currentTab === item} closesSettings={inSettings && currentTab === item} />
      ))}
    </nav>
  );
}

function TabLink({ item, active, closesSettings }: { item: NavItem; active: boolean; closesSettings: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      transitionTypes={closesSettings ? POP : undefined}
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
