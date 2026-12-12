"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { settingsHref, settingsSectionsFor } from "@/lib/nav-items";
import { useAuth } from "@/lib/auth-context";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { PageHeader } from "@/components/app/page-header";

// Desktop lists the sections in the sidebar, so the index just opens the
// first one. At phone width it's the list itself, iOS Settings-style.
export default function Page() {
  const { user } = useAuth();
  const isDesktop = useIsDesktop();
  const router = useRouter();
  const sections = settingsSectionsFor(user?.role === "owner");

  useEffect(() => {
    if (isDesktop) router.replace(settingsHref(sections[0].slug));
  }, [isDesktop, router, sections]);

  if (isDesktop !== false) return null;

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <PageHeader section="settings" />
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <ul className="flex flex-col">
          {sections.map(({ slug, label, description, icon: Icon }) => (
            <li key={slug}>
              <Link
                href={settingsHref(slug)}
                className="-mx-2 flex min-h-14 items-center gap-3 rounded-md px-2 py-2 active:bg-raised"
              >
                <Icon className="size-4.5 shrink-0 text-muted-foreground" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-body text-foreground">{label}</span>
                  <span className="truncate text-footnote text-muted-foreground">{description}</span>
                </span>
                <ChevronRight className="size-4 text-faint" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
