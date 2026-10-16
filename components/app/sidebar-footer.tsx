"use client";

import { useState } from "react";
import { Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IconTooltip } from "@/components/ui/tooltip";
import { APP_VERSION, CHANGELOG } from "@/lib/changelog";
import type { useWhatsNew } from "@/lib/use-whats-new";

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

export function SidebarFooter({ whatsNew }: { whatsNew: WhatsNew }) {
  const changelog = useChangelogDialog(whatsNew);
  return (
    <div className="border-t border-border p-3">
      {changelog.dialog}
      <button
        type="button"
        onClick={changelog.open}
        aria-label={whatsNew.unseen ? `Relorum ${APP_VERSION}, new updates` : `Relorum ${APP_VERSION}, what's new`}
        className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-caption text-faint transition-colors hover:bg-raised hover:text-muted-foreground"
      >
        <span className="flex items-center gap-1.5 tabular-nums">
          Relorum {APP_VERSION}
          {whatsNew.unseen && <span aria-hidden className="size-1.5 rounded-full bg-accent" />}
        </span>
        <Badge variant="accent">Early access</Badge>
      </button>
    </div>
  );
}

export function SidebarRailFooter({ whatsNew, children }: { whatsNew: WhatsNew; children?: React.ReactNode }) {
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
      {children}
    </div>
  );
}
