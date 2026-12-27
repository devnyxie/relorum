import { CircleUser, Database, HandCoins, ImageUp, Info, Landmark, Server, SlidersHorizontal, Tags, WandSparkles, type LucideIcon } from "lucide-react";
import { managesInstance, type Role } from "./auth-api";
import { SETTINGS_LINK } from "./nav-items";

// In the order they're shown. One without a label is set apart by space alone.
const GROUPS = [
  { id: "profile" },
  { id: "money", label: "Money" },
  { id: "organize", label: "Organize" },
  { id: "app", label: "App" },
  { id: "about" },
] as const satisfies readonly { id: string; label?: string }[];

export type SettingsGroupId = (typeof GROUPS)[number]["id"];

type SectionShape = {
  slug: string;
  group: SettingsGroupId;
  label: string;
  description: string;
  icon: LucideIcon;
  // Only for the owner and admins.
  managersOnly?: boolean;
};

// Each is its own page under /settings. Every list of them - both desktop
// layouts, the phone screen, search - is drawn from here.
const SECTIONS = [
  { slug: "account", group: "profile", label: "Account", description: "Name, sign-in, delete account", icon: CircleUser },
  { slug: "bank", group: "money", label: "Banks & accounts", description: "Connected banks, cash and other accounts", icon: Landmark },
  { slug: "income", group: "money", label: "Income", description: "When you get paid", icon: HandCoins },
  { slug: "rules", group: "organize", label: "Naming rules", description: "How new bank payments are named", icon: WandSparkles },
  { slug: "tags", group: "organize", label: "Tags", description: "Your tags and their colors", icon: Tags },
  { slug: "icons", group: "organize", label: "Icons", description: "Icons you've uploaded", icon: ImageUp },
  { slug: "preferences", group: "app", label: "Preferences", description: "Currency, region, categorization", icon: SlidersHorizontal },
  { slug: "data", group: "app", label: "Data", description: "Export what's yours", icon: Database },
  { slug: "instance", group: "app", label: "Instance", description: "People, invites, services, version", icon: Server, managersOnly: true },
  { slug: "about", group: "about", label: "About", description: "Version, docs, source code", icon: Info },
] as const satisfies readonly SectionShape[];

export type SettingsSlug = (typeof SECTIONS)[number]["slug"];
export type SettingsSection = SectionShape & { slug: SettingsSlug };
export type SettingsGroup = { id: SettingsGroupId; label?: string; sections: SettingsSection[] };

export const SETTINGS_SECTIONS: readonly SettingsSection[] = SECTIONS;

export function settingsGroupsFor(role: Role | undefined): SettingsGroup[] {
  return GROUPS.map((group) => ({
    ...group,
    sections: SETTINGS_SECTIONS.filter((s) => s.group === group.id && (!s.managersOnly || managesInstance(role))),
  })).filter((group) => group.sections.length > 0);
}

export function settingsSectionsFor(role: Role | undefined): SettingsSection[] {
  return settingsGroupsFor(role).flatMap((group) => group.sections);
}

export function settingsHref(slug: SettingsSlug): string {
  return `${SETTINGS_LINK.href}/${slug}`;
}
