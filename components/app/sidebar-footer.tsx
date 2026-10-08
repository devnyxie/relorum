"use client";

import { useState } from "react";
import Link from "next/link";
import { Settings, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IconTooltip } from "@/components/ui/tooltip";
import { APP_VERSION, CHANGELOG, CURRENT_RELEASE } from "@/lib/changelog";
import { SETTINGS_LINK } from "@/lib/nav-items";
import { cn } from "@/lib/utils";
import type { useWhatsNew } from "@/lib/use-whats-new";
import { SidebarNavLink } from "./sidebar-nav-link";

type WhatsNew = ReturnType<typeof useWhatsNew>;

function formatReleaseDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function ChangelogDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>What&apos;s new</DialogTitle>
          <DialogClose>
            <X className="size-4" />
          </DialogClose>
        </DialogHeader>
        <DialogBody>
          <ol className="flex flex-col gap-6">
            {CHANGELOG.map((release) => (
              <li key={release.version} className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-subhead font-medium text-foreground">{release.title}</h3>
                  <span className="shrink-0 text-caption tabular-nums text-faint">
                    {release.version} · {formatReleaseDate(release.date)}
                  </span>
                </div>
                <ul className="flex list-disc flex-col gap-1 pl-5 text-footnote text-muted-foreground">
                  {release.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

function useChangelogDialog(whatsNew: WhatsNew) {
  const [open, setOpen] = useState(false);
  return {
    open: () => {
      setOpen(true);
      whatsNew.markSeen();
    },
    dialog: <ChangelogDialog open={open} onOpenChange={setOpen} />,
  };
}

function WhatsNewCard({ onDismiss, onOpen }: { onDismiss: () => void; onOpen: () => void }) {
  return (
    <div className="relative rounded-xl bg-raised p-3 pr-8 animate-fade-in">
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss what's new"
        className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-md text-faint transition-colors hover:bg-card hover:text-foreground"
      >
        <X className="size-3.5" />
      </button>
      <p className="flex items-center gap-1.5 text-caption2 font-medium uppercase tracking-widest text-accent">
        <Sparkles className="size-3" />
        New in {APP_VERSION}
      </p>
      <p className="mt-1 text-footnote font-medium text-foreground">{CURRENT_RELEASE.title}</p>
      <ul className="mt-1 flex flex-col gap-0.5 text-caption text-muted-foreground">
        {CURRENT_RELEASE.highlights.slice(0, 3).map((h) => (
          <li key={h}>{h}</li>
        ))}
      </ul>
      <button type="button" onClick={onOpen} className="mt-2 text-caption text-accent hover:underline">
        See all updates
      </button>
    </div>
  );
}

export function SidebarFooter({ settingsActive, whatsNew }: { settingsActive: boolean; whatsNew: WhatsNew }) {
  const changelog = useChangelogDialog(whatsNew);
  return (
    <div className="flex flex-col gap-2 border-t border-border p-3">
      {changelog.dialog}
      {whatsNew.unseen && <WhatsNewCard onDismiss={whatsNew.markSeen} onOpen={changelog.open} />}
      <SidebarNavLink
        href={SETTINGS_LINK.href}
        label={SETTINGS_LINK.label}
        icon={SETTINGS_LINK.icon}
        active={settingsActive}
      />
      <button
        type="button"
        onClick={changelog.open}
        className="flex items-center justify-between rounded-md px-3 py-1.5 text-caption text-faint transition-colors hover:bg-raised hover:text-muted-foreground"
      >
        <span className="tabular-nums">Relorum {APP_VERSION}</span>
        <Badge variant="accent">Early access</Badge>
      </button>
    </div>
  );
}

export function SidebarRailFooter({
  settingsActive,
  whatsNew,
  children,
}: {
  settingsActive: boolean;
  whatsNew: WhatsNew;
  children?: React.ReactNode;
}) {
  const changelog = useChangelogDialog(whatsNew);
  return (
    <div className="flex flex-col gap-1.5 border-t border-border pt-3">
      {changelog.dialog}
      <IconTooltip
        label={whatsNew.unseen ? `New in ${APP_VERSION}` : `Relorum ${APP_VERSION}`}
        onClick={changelog.open}
        className="relative flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-raised/60 hover:text-foreground"
      >
        <Sparkles className="h-4 w-4" />
        {whatsNew.unseen && (
          <span aria-hidden className="absolute top-1.5 right-1.5 size-2 rounded-full bg-accent ring-2 ring-surface" />
        )}
      </IconTooltip>
      <IconTooltip
        label={SETTINGS_LINK.label}
        render={
          <Link
            href={SETTINGS_LINK.href}
            aria-current={settingsActive ? "page" : undefined}
            className={cn(
              "flex size-9 items-center justify-center rounded-md transition-colors",
              settingsActive ? "bg-raised text-foreground" : "text-muted-foreground hover:bg-raised/60 hover:text-foreground",
            )}
          />
        }
      >
        <Settings className="h-4 w-4" />
      </IconTooltip>
      {children}
    </div>
  );
}
