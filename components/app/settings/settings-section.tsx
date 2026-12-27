"use client";

import { notFound } from "next/navigation";
import { SETTINGS_SECTIONS, type SettingsSlug } from "@/lib/settings-sections";
import { useAuth } from "@/lib/auth-context";
import { managesInstance } from "@/lib/auth-api";
import { SettingsPage } from "@/components/app/settings/settings-page";
import { AccountSection } from "@/components/app/settings/account-section";
import { PreferencesSection } from "@/components/app/settings/preferences-section";
import { TagsSection } from "@/components/app/settings/tags-section";
import { IconsSection } from "@/components/app/settings/icons-section";
import { BankSection } from "@/components/app/settings/bank/bank-section";
import { IncomeList } from "@/components/app/income/income-list";
import { RulesSection } from "@/components/app/settings/rules-section";
import { DataSection } from "@/components/app/settings/data-section";
import { AboutSection } from "@/components/app/settings/about-section";

// Instance has tabs of its own, so it's a route: app/(app)/settings/instance.
const SECTION_CONTENT: Record<Exclude<SettingsSlug, "instance">, React.ComponentType> = {
  account: AccountSection,
  preferences: PreferencesSection,
  bank: BankSection,
  income: IncomeList,
  rules: RulesSection,
  tags: TagsSection,
  icons: IconsSection,
  data: DataSection,
  about: AboutSection,
};

const SECTION_INTRO: Partial<Record<SettingsSlug, string>> = {
  income:
    "Your paydays are what Flexible counts down to: it shows what you can spend until the next one, after the bills due before then and what wishes set aside. Without them it can't tell how long your money has to last.",
};

export function SettingsSectionPage({ slug }: { slug: string }) {
  const { user } = useAuth();
  const section = SETTINGS_SECTIONS.find((s) => s.slug === slug);
  if (!section || section.slug === "instance" || (section.managersOnly && !managesInstance(user?.role))) notFound();
  const Content = SECTION_CONTENT[section.slug];

  return (
    <SettingsPage title={section.label} intro={SECTION_INTRO[section.slug]}>
      <Content />
    </SettingsPage>
  );
}
