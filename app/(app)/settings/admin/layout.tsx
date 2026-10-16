"use client";

import Link from "next/link";
import { notFound, usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { ADMIN_TABS, adminTabHref } from "@/components/app/admin/admin-tabs";

// Full width, unlike other settings pages: the admin tools are tables and
// previews. A UX gate only - every /admin/* API route enforces it server-side.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const pathname = usePathname();
  if (!user?.is_admin) notFound();

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      <PageHeader title="Admin" />
      <nav aria-label="Admin sections" className="flex shrink-0 gap-1 overflow-x-auto border-b border-border px-4 [scrollbar-width:none]">
        {ADMIN_TABS.map(({ slug, label }) => {
          const href = adminTabHref(slug);
          const active = pathname === href;
          return (
            <Link
              key={slug}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative shrink-0 px-3 py-2.5 text-footnote transition-colors",
                active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                active && "after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full after:bg-foreground",
              )}
            >
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </main>
  );
}
