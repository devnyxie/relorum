"use client";

import Link from "next/link";
import { notFound, usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { SettingsPage } from "@/components/app/settings/settings-page";
import { INSTANCE_TABS, instanceTabHref } from "@/components/app/instance/instance-tabs";

// A UX gate only: every /instance/* and /admin/* API route checks the owner
// role itself.
export default function InstanceLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (user && user.role !== "owner") notFound();

  return (
    <SettingsPage title="Instance">
      <InstanceTabs />
      {children}
    </SettingsPage>
  );
}

function InstanceTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Instance sections" className="-mt-2 flex items-center gap-1 border-b border-border">
      {INSTANCE_TABS.map(({ slug, label }) => {
        const href = instanceTabHref(slug);
        const active = pathname === href;
        return (
          <Link
            key={slug}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative px-3 py-2.5 text-footnote transition-colors",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              active && "after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full after:bg-foreground",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
