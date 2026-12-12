"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { SETTINGS_LINK } from "@/lib/nav-items";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { PageHeader } from "@/components/app/page-header";
import { useNavSettingsSidebar } from "@/components/app/nav/nav-frame";
import { SettingsHeading } from "./settings-frame";

// The frame every settings section page shares. At phone width there's no
// sidebar listing the sections, so the header leads back to the index.
export function SettingsPage({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const isDesktop = useIsDesktop();
  const inFrame = useNavSettingsSidebar();

  if (inFrame) {
    return (
      <div className="flex max-w-3xl flex-col gap-6">
        <SettingsHeading title={title} />
        {children}
      </div>
    );
  }

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <PageHeader
        title={
          isDesktop === false ? (
            <Link
              href={SETTINGS_LINK.href}
              className="-ml-1.5 flex items-center gap-0.5"
            >
              <ChevronLeft
                className="size-5.5 text-foreground"
                strokeWidth={2.5}
                aria-hidden
              />
              {title}
            </Link>
          ) : (
            title
          )
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-6 animate-fade-in">
          {children}
        </div>
      </div>
    </main>
  );
}
