"use client";

import { ExternalLink } from "lucide-react";
import { APP_VERSION } from "@/lib/changelog";
import { DOCS_URL, ISSUES_URL, SOURCE_URL } from "@/lib/links";
import { useReleaseNotes } from "@/components/app/nav/release-notes";
import { Button } from "@/components/ui/button";
import { SettingsRow, SettingsSection } from "./settings-list";

function Out({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-footnote text-foreground hover:underline">
      {children}
      <ExternalLink className="size-3 text-muted-foreground" aria-hidden />
    </a>
  );
}

export function AboutSection() {
  const releaseNotes = useReleaseNotes();

  return (
    <div className="flex flex-col gap-8">
      <SettingsSection title="Relorum" description="Self-hosted and open source.">
        <SettingsRow label="Version">
          <span className="text-footnote text-foreground tabular-nums">{APP_VERSION}</span>
          <Button variant="ghost" size="sm" onClick={releaseNotes.show}>
            What&apos;s new
          </Button>
        </SettingsRow>
        <SettingsRow label="Documentation" description="Setting up, connecting banks, updating.">
          <Out href={DOCS_URL}>Open</Out>
        </SettingsRow>
        <SettingsRow label="Source code">
          <Out href={SOURCE_URL}>GitHub</Out>
        </SettingsRow>
        <SettingsRow label="Something wrong?" description="Bugs and ideas go to the issue tracker.">
          <Out href={ISSUES_URL}>Report</Out>
        </SettingsRow>
      </SettingsSection>
      {releaseNotes.dialog}
    </div>
  );
}
