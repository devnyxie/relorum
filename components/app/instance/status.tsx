"use client";

import { Fragment } from "react";
import { ExternalLink } from "lucide-react";
import { useInstanceStatus, type InstanceStatus as Status } from "@/lib/instance-api";
import { TestEmailRow } from "./test-email-row";
import { APP_VERSION } from "@/lib/changelog";
import { docsUrl } from "@/lib/links";
import { cn } from "@/lib/utils";
import { SettingsRow, SettingsSection } from "@/components/app/settings/settings-list";
import { ExchangeRatesSection } from "./exchange-rates-section";
import { PlaceDataSection } from "./place-data-section";

// What each optional service gives people, and where its setup is explained.
const FEATURES: { key: keyof Status["features"]; label: string; on: string; off: string; doc: string }[] = [
  {
    key: "bank",
    label: "Bank sync",
    on: "Banks can be connected through Enable Banking.",
    off: "Nobody can connect a bank. Set ENABLE_BANKING_APP_ID and the key.",
    doc: "install#bank-access",
  },
  {
    key: "mail",
    label: "Email",
    on: "Sign-ups are verified and passwords reset by email.",
    off: "Sign-ups aren't verified; reset passwords from the command line.",
    doc: "configuration#email",
  },
  {
    key: "google",
    label: "Sign in with Google",
    on: "Offered on the sign-in page.",
    off: "Not offered.",
    doc: "sign-in#google",
  },
  {
    key: "github",
    label: "Sign in with GitHub",
    on: "Offered on the sign-in page.",
    off: "Not offered.",
    doc: "sign-in#github",
  },
];

export function InstanceStatus() {
  const status = useInstanceStatus();

  return (
    <div className="flex flex-col gap-8">
      <SettingsSection title="Services" description="Set in the server's .env; a restart applies changes.">
        {FEATURES.map((f) => {
          const on = status?.features[f.key];
          const row = (
            <SettingsRow
              key={f.key}
              label={f.label}
              description={
                <>
                  {status ? (on ? f.on : f.off) : "…"}{" "}
                  {status && !on && (
                    <a href={docsUrl(f.doc)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline underline-offset-2 hover:text-foreground">
                      How to set it up
                      <ExternalLink className="size-3" aria-hidden />
                    </a>
                  )}
                </>
              }
            >
              <span className={cn("text-footnote", on ? "text-foreground" : "text-muted-foreground")}>
                {status ? (on ? "On" : "Off") : ""}
              </span>
            </SettingsRow>
          );
          if (f.key !== "mail" || !on) return row;
          return (
            <Fragment key={f.key}>
              {row}
              <TestEmailRow />
            </Fragment>
          );
        })}
      </SettingsSection>

      <SettingsSection title="Version">
        <SettingsRow label="Web app" description="Update with docker compose pull, then docker compose up -d.">
          <span className="text-footnote text-foreground tabular-nums">{APP_VERSION}</span>
        </SettingsRow>
        <SettingsRow label="API">
          <span className="text-footnote text-foreground tabular-nums">{status?.version ?? "…"}</span>
        </SettingsRow>
      </SettingsSection>

      <PlaceDataSection />

      <ExchangeRatesSection />
    </div>
  );
}
