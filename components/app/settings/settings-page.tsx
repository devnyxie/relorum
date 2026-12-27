"use client";

import { SETTINGS_LINK } from "@/lib/nav-items";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { BackTitle, PageHeader } from "@/components/app/page-header";
import { useNavSettingsSidebar } from "@/components/app/nav/nav-frame";
import { cn } from "@/lib/utils";
import { SettingsHeading } from "./settings-frame";

// The frame every settings section page shares. At phone width there's no
// sidebar listing the sections, so the header leads back to the index.
export function SettingsPage({
  title,
  intro,
  children,
}: {
  title: string;
  // What the section is for, under its title.
  intro?: string;
  children: React.ReactNode;
}) {
  const isDesktop = useIsDesktop();
  const inFrame = useNavSettingsSidebar();
  const lead = intro && <p className="max-w-prose text-footnote text-muted-foreground">{intro}</p>;

  if (inFrame) {
    return (
      <div className="flex max-w-3xl flex-col gap-6">
        <SettingsHeading title={title} />
        {lead}
        {children}
      </div>
    );
  }

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <PageHeader
        column="2xl"
        title={isDesktop === false ? <BackTitle href={SETTINGS_LINK.href}>{title}</BackTitle> : title}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className={cn("mx-auto flex w-full max-w-2xl flex-col gap-6 p-6", isDesktop !== false && "animate-fade-in")}>
          {lead}
          {children}
        </div>
      </div>
    </main>
  );
}
