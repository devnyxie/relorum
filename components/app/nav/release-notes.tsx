"use client";

import { useState } from "react";
import { Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SidebarMenuButton, useSidebar } from "@/components/ui/sidebar";
import { APP_VERSION, CHANGELOG } from "@/lib/changelog";
import { useWhatsNew } from "@/lib/use-whats-new";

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

// The changelog, reachable from whichever navigation layout is active.
export function useReleaseNotes() {
  const whatsNew = useWhatsNew();
  const [open, setOpen] = useState(false);
  return {
    unseen: whatsNew.unseen,
    label: whatsNew.unseen ? `New in ${APP_VERSION}` : `Relorum ${APP_VERSION}`,
    show() {
      setOpen(true);
      whatsNew.markSeen();
    },
    dialog: <ChangelogDialog open={open} onOpenChange={setOpen} />,
  };
}

// The app's version, pinned to the bottom so it reads as app-level rather
// than another destination; opens the changelog.
export function SidebarReleaseNotes() {
  const { state } = useSidebar();
  const notes = useReleaseNotes();
  return (
    <>
      {notes.dialog}
      {state === "collapsed" ? (
        <SidebarMenuButton tooltip={notes.label} onClick={notes.show} className="relative">
          <Sparkles />
          {notes.unseen && (
            <span aria-hidden className="absolute top-1 right-1 size-2 rounded-full bg-accent ring-2 ring-sidebar" />
          )}
        </SidebarMenuButton>
      ) : (
        <button
          type="button"
          onClick={notes.show}
          aria-label={notes.unseen ? `Relorum ${APP_VERSION}, new updates` : `Relorum ${APP_VERSION}, what's new`}
          className="flex w-full items-center justify-between whitespace-nowrap rounded-md px-2 py-1.5 text-caption text-faint transition-colors hover:bg-sidebar-accent hover:text-muted-foreground"
        >
          <span className="flex items-center gap-1.5 tabular-nums">
            Relorum {APP_VERSION}
            {notes.unseen && <span aria-hidden className="size-1.5 rounded-full bg-accent" />}
          </span>
          <Badge variant="accent">Early access</Badge>
        </button>
      )}
    </>
  );
}
