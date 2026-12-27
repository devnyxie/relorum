"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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

export function useReleaseNotes() {
  const whatsNew = useWhatsNew();
  const [open, setOpen] = useState(false);
  return {
    unseen: whatsNew.unseen,
    label: whatsNew.unseen ? `New in ${APP_VERSION}` : "What's new",
    show() {
      setOpen(true);
      whatsNew.markSeen();
    },
    dialog: <ChangelogDialog open={open} onOpenChange={setOpen} />,
  };
}
