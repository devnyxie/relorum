"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { SETTINGS_LINK } from "@/lib/nav-items";
import { settingsGroupsFor, settingsHref, settingsSectionsFor, type SettingsSection } from "@/lib/settings-sections";
import { useCurrentTab } from "@/lib/current-tab";
import { APP_VERSION } from "@/lib/changelog";
import { useAuth } from "@/lib/auth-context";
import { useIsDesktop } from "@/lib/use-is-desktop";
import { BackTitle, PageHeader } from "@/components/app/page-header";
import { PersonAvatar, personName } from "@/components/app/person-avatar";
import { useAccountActions, type AccountAction } from "@/components/app/nav/account-actions";
import { PUSH } from "@/components/app/nav/page-motion";
import { cn } from "@/lib/utils";

// Desktop lists the sections beside the page, so the index just opens the
// first one. At phone width it's the list itself, iOS Settings-style.
export function SettingsIndex() {
  const { user } = useAuth();
  const isDesktop = useIsDesktop();
  const router = useRouter();

  useEffect(() => {
    if (isDesktop) router.replace(settingsHref(settingsSectionsFor(user?.role)[0].slug));
  }, [isDesktop, router, user?.role]);

  return isDesktop === false ? <SettingsScreen /> : null;
}

function SettingsScreen() {
  const { user } = useAuth();
  const { actions, dialog } = useAccountActions();
  const tab = useCurrentTab();
  const last = actions.filter((a) => !a.group);

  return (
    <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
      {dialog}
      <PageHeader title={<BackTitle href={tab.href}>{SETTINGS_LINK.label}</BackTitle>} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-6 px-4 py-5">
          {settingsGroupsFor(user?.role).map(({ id, label, sections }) => (
            <Group key={id} label={label}>
              {sections.map((section) =>
                section.slug === "account" ? (
                  <ProfileRow key={section.slug} section={section} />
                ) : (
                  <SectionRow key={section.slug} section={section} />
                ),
              )}
              {actions.filter((a) => a.group === id).map((a) => <ActionRow key={a.id} action={a} />)}
            </Group>
          ))}
          <div className="flex flex-col gap-3">
            <Group>{last.map((a) => <ActionRow key={a.id} action={a} />)}</Group>
            <p className="text-center text-caption tabular-nums text-faint">Relorum {APP_VERSION}</p>
          </div>
        </div>
      </div>
    </main>
  );
}

function Group({ label, children }: { label?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      {label && <h2 className="px-1 text-footnote font-medium text-muted-foreground">{label}</h2>}
      <ul className="divide-y divide-border/60 overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">{children}</ul>
    </section>
  );
}

const ROW = "flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left transition-colors active:bg-raised disabled:opacity-50";

function RowIcon({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return <Icon className={cn("size-4.5 shrink-0 text-muted-foreground", className)} />;
}

function RowText({ title, detail, className }: { title: string; detail?: string; className?: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className={cn("truncate text-body text-foreground", className)}>{title}</span>
      {detail && <span className="truncate text-footnote text-muted-foreground">{detail}</span>}
    </span>
  );
}

function SectionRow({ section: { slug, label, description, icon } }: { section: SettingsSection }) {
  return (
    <li>
      <Link href={settingsHref(slug)} transitionTypes={PUSH} className={ROW}>
        <RowIcon icon={icon} />
        <RowText title={label} detail={description} />
        <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
      </Link>
    </li>
  );
}

// The account page, shown as whose it is.
function ProfileRow({ section }: { section: SettingsSection }) {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <li>
      <Link href={settingsHref(section.slug)} transitionTypes={PUSH} className={ROW}>
        <PersonAvatar person={user} size="lg" />
        <RowText title={personName(user)} detail={user.email} />
        <span className="sr-only">{section.label}</span>
        <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
      </Link>
    </li>
  );
}

function ActionRow({ action: { label, icon, run, dot, disabled, leaves } }: { action: AccountAction }) {
  const tone = leaves ? "text-destructive-soft" : undefined;
  return (
    <li>
      <button type="button" onClick={run} disabled={disabled} className={ROW}>
        <RowIcon icon={icon} className={tone} />
        <RowText title={label} className={tone} />
        {dot && <span aria-hidden className="size-2 shrink-0 rounded-full bg-accent" />}
      </button>
    </li>
  );
}
