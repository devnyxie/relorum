"use client";

import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";
import { useAppNav } from "@/components/app/nav/use-app-nav";
import { NavRow, UserAvatar } from "@/components/app/nav/nav-parts";
import { useNavSettingsSidebar } from "@/components/app/nav/nav-frame";
import { PageTitle } from "@/components/app/page-header";

// The whole of settings in one centered container, GitHub-style: who you
// are across the top, the sections in a sticky column, the page beside it.
// The container scrolls as one, so the scrollbar sits at the window edge.
export function SettingsFrame({ children }: { children: React.ReactNode }) {
  const inPage = useNavSettingsSidebar();
  if (!inPage) return children;

  return (
    <main className="relative min-h-0 min-w-0 flex-1 overflow-y-auto bg-background">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-8 py-8">
        <Identity />
        <div className="flex items-start gap-10">
          <SectionList />
          <div className="min-w-0 flex-1 animate-fade-in">{children}</div>
        </div>
      </div>
    </main>
  );
}

function Identity() {
  const { user } = useAuth();
  if (!user) return null;
  const name = `${user.first_name} ${user.last_name}`.trim();
  return (
    <div className="flex items-center gap-3">
      <UserAvatar size="lg" />
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-headline font-medium text-foreground">
          {name || user.email}
        </span>
        <span className="truncate text-footnote text-muted-foreground">
          Your settings
        </span>
      </div>
    </div>
  );
}

function SectionList() {
  const { settings } = useAppNav();
  return (
    <nav aria-label="Settings sections" className="sticky top-0 w-60 shrink-0">
      <ul className="flex flex-col gap-0.5">
        {settings.map(({ slug, label, icon: Icon, href, active }) => (
          <NavRow
            key={slug}
            href={href}
            label={label}
            icon={<Icon className="size-4 shrink-0" />}
            active={active}
          />
        ))}
      </ul>
    </nav>
  );
}

// A section's heading inside the frame, where it sits in the page column
// rather than in a page bar. Tabs passed as children sit on its rule.
export function SettingsHeading({
  title,
  children,
}: {
  title: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col border-b border-border",
        children ? "gap-1" : "pb-3",
      )}
    >
      <PageTitle className="text-title3">{title}</PageTitle>
      {children}
    </div>
  );
}
