"use client";

import Link from "next/link";
import { notFound, usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { useNavSettingsSidebar } from "@/components/app/nav/nav-frame";
import { SettingsHeading } from "@/components/app/settings/settings-frame";
import { ADMIN_GROUPS, adminTabHref } from "@/components/app/admin/admin-tabs";

// Full width, unlike other settings pages: the admin tools are tables and
// previews. A UX gate only - every /admin/* API route enforces it server-side.
export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const inFrame = useNavSettingsSidebar();
  if (user?.role !== "owner") notFound();

  if (inFrame) {
    return (
      <div className="flex flex-col gap-6">
        <SettingsHeading title="Admin">
          <AdminTabs />
        </SettingsHeading>
        {children}
      </div>
    );
  }

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <PageHeader title="Admin" />
      <AdminTabs className="border-b border-border px-4" />
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </main>
  );
}

function AdminTabs({ className }: { className?: string }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Admin sections"
      className={cn(
        "flex shrink-0 items-center overflow-x-auto [scrollbar-width:none]",
        className,
      )}
    >
      {ADMIN_GROUPS.map((group, i) => (
        <div
          key={group.label}
          role="group"
          aria-label={group.label}
          className={cn(
            "flex shrink-0 items-center gap-1",
            i > 0 && "ml-3 border-l border-border pl-3",
          )}
        >
          <span className="shrink-0 pr-1 text-caption2 font-medium tracking-wide text-faint uppercase">
            {group.label}
          </span>
          {group.tabs.map(({ slug, label }) => {
            const href = adminTabHref(slug);
            const active = pathname === href;
            return (
              <Link
                key={slug}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative shrink-0 px-3 py-2.5 text-footnote transition-colors",
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                  active &&
                    "after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full after:bg-foreground",
                )}
              >
                {label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
