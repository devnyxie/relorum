import { CalendarDays, Gift, Home, Radar, Receipt, Settings, type LucideIcon } from "lucide-react";

export type Page = "home" | "tracked" | "calendar" | "expenses" | "wishlist" | "settings";

export type NavItem = {
  key: Page;
  label: string;
  icon: LucideIcon;
  href: string;
};

// Single source of truth for primary nav destinations - read by both the
// desktop sidebar and the phone-width bottom tab bar so the two can't drift
// out of sync with each other. The tab bar holds five at most.
export const NAV: NavItem[] = [
  { key: "home", label: "Home", icon: Home, href: "/" },
  { key: "tracked", label: "Tracked", icon: Radar, href: "/tracked" },
  { key: "calendar", label: "Calendar", icon: CalendarDays, href: "/calendar" },
  { key: "expenses", label: "Expenses", icon: Receipt, href: "/expenses" },
  { key: "wishlist", label: "Wishlist", icon: Gift, href: "/wishlist" },
];

export function pageForPathname(pathname: string): Page {
  if (pathname.startsWith("/calendar")) return "calendar";
  if (pathname.startsWith("/expenses")) return "expenses";
  if (pathname.startsWith("/settings")) return "settings";
  if (pathname.startsWith("/tracked")) return "tracked";
  if (pathname.startsWith("/wishlist")) return "wishlist";
  // "/" is Home; "/overview" redirects there.
  return "home";
}

export const SETTINGS_LINK: NavItem = {
  key: "settings",
  label: "Settings",
  icon: Settings,
  href: "/settings",
};

export const DESTINATIONS: NavItem[] = [...NAV, SETTINGS_LINK];
