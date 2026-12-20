"use client";

import { Suspense } from "react";
import { notFound, useParams } from "next/navigation";
import { SETTINGS_SECTIONS } from "@/lib/nav-items";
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

const SECTION_CONTENT: Record<string, React.ComponentType> = {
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

const SECTION_INTRO: Record<string, string> = {
  income:
    "Your paydays are what Flexible counts down to: it shows what you can spend until the next one, after the bills due before then and what wishes set aside. Without them it can't tell how long your money has to last.",
};

export default function Page() {
  const { section: slug } = useParams<{ section: string }>();
  const { user } = useAuth();
  const section = SETTINGS_SECTIONS.find((s) => s.slug === slug);
  const Content = SECTION_CONTENT[slug];
  if (!section || !Content || (section.managersOnly && !managesInstance(user?.role))) notFound();

  return (
    <SettingsPage title={section.label} intro={SECTION_INTRO[slug]}>
      {/* The bank page reads the OAuth callback's ?bank= result. */}
      <Suspense fallback={null}>
        <Content />
      </Suspense>
    </SettingsPage>
  );
}
