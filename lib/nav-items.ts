import {
  type LucideIcon,
  Home,
  Radar,
  CalendarDays,
  Receipt,
  Settings,
} from "lucide-react";

export type Page = "home" | "tracked" | "calendar" | "expenses" | "settings";

export type NavItem = { key: Page; label: string; icon: LucideIcon; href: string };

// Single source of truth for primary nav destinations - read by both the
// desktop sidebar and the phone-width bottom tab bar so the two can't drift
// out of sync with each other.
export const NAV: NavItem[] = [
  { key: "home", label: "Home", icon: Home, href: "/" },
  { key: "tracked", label: "Tracked", icon: Radar, href: "/tracked" },
  { key: "calendar", label: "Calendar", icon: CalendarDays, href: "/calendar" },
  { key: "expenses", label: "Expenses", icon: Receipt, href: "/expenses" },
];

export const SETTINGS_LINK: NavItem = {
  key: "settings",
  label: "Settings",
  icon: Settings,
  href: "/settings",
};
