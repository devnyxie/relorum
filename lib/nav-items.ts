import { CalendarDays, WandSparkles, Database, Gift, HandCoins, Home, ImageUp, Info, Landmark, Radar, Receipt, Server, Settings, SlidersHorizontal, Tags, User, type LucideIcon } from "lucide-react";
import { managesInstance, type Role } from "./auth-api";

export type Page = "home" | "tracked" | "calendar" | "expenses" | "wishlist" | "settings";

export type NavItem = {
  key: Page;
  label: string;
  icon: LucideIcon;
  href: string;
  // Left out of the phone tab bar, which holds five; reached from Home there.
  sidebarOnly?: boolean;
};

// Single source of truth for primary nav destinations - read by both the
// desktop sidebar and the phone-width bottom tab bar so the two can't drift
// out of sync with each other.
export const NAV: NavItem[] = [
  { key: "home", label: "Home", icon: Home, href: "/" },
  { key: "tracked", label: "Tracked", icon: Radar, href: "/tracked" },
  { key: "calendar", label: "Calendar", icon: CalendarDays, href: "/calendar" },
  { key: "expenses", label: "Expenses", icon: Receipt, href: "/expenses" },
  { key: "wishlist", label: "Wishlist", icon: Gift, href: "/wishlist", sidebarOnly: true },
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

export type SettingsSection = {
  slug: string;
  label: string;
  description: string;
  icon: LucideIcon;
  // Only for the owner and admins.
  managersOnly?: boolean;
};

// Each is its own page under /settings - listed by the sidebar's Settings
// group and, at phone width, by the /settings index.
export const SETTINGS_SECTIONS: SettingsSection[] = [
  { slug: "account", label: "Account", description: "Name, sign-in, delete account", icon: User },
  { slug: "preferences", label: "Preferences", description: "Currency, region, categorization", icon: SlidersHorizontal },
  { slug: "bank", label: "Banks & accounts", description: "Connected banks, cash and other accounts", icon: Landmark },
  { slug: "income", label: "Income", description: "When you get paid", icon: HandCoins },
  { slug: "rules", label: "Naming rules", description: "How new bank payments are named", icon: WandSparkles },
  { slug: "tags", label: "Tags", description: "Your tags and their colors", icon: Tags },
  { slug: "icons", label: "Icons", description: "Icons you've uploaded", icon: ImageUp },
  { slug: "data", label: "Data", description: "Export what's yours", icon: Database },
  { slug: "instance", label: "Instance", description: "People, invites, services, version", icon: Server, managersOnly: true },
  { slug: "about", label: "About", description: "Version, docs, source code", icon: Info },
];

export function settingsSectionsFor(role: Role | undefined): SettingsSection[] {
  return SETTINGS_SECTIONS.filter((s) => !s.managersOnly || managesInstance(role));
}

export function settingsHref(slug: string): string {
  return `${SETTINGS_LINK.href}/${slug}`;
}
