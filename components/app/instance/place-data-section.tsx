"use client";

import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { SettingsLoading, SettingsRow, SettingsSection } from "@/components/app/settings/settings-list";
import { listPlaceDatasets, type PlaceDataset } from "@/lib/instance-api";
import { countryFlag, countryName } from "@/lib/regions";
import { docsUrl } from "@/lib/links";

const count = new Intl.NumberFormat();
const date = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

export function PlaceDataSection() {
  const [datasets, setDatasets] = useState<PlaceDataset[] | null>(null);

  useEffect(() => {
    listPlaceDatasets()
      .then(setDatasets)
      .catch(() => toast.error("Couldn't load place data"));
  }, []);

  return (
    <SettingsSection
      title="Place data"
      description="Recognizes shops and restaurants the built-in merchant list doesn't know, for people in these countries."
      footer={
        <a href={docsUrl("place-data")} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline underline-offset-2 hover:text-foreground">
          Import or remove a country
          <ExternalLink className="size-3" aria-hidden />
        </a>
      }
    >
      {!datasets ? (
        <SettingsLoading />
      ) : datasets.length === 0 ? (
        <p className="text-footnote text-muted-foreground">
          None imported. Payments at places Relorum doesn&apos;t know stay uncategorized.
        </p>
      ) : (
        datasets.map((d) => (
          <SettingsRow
            key={d.country}
            label={
              <span className="inline-flex items-center gap-2">
                <span aria-hidden>{countryFlag(d.country)}</span>
                {countryName(d.country)}
              </span>
            }
            description={`${count.format(d.places)} places`}
          >
            <span className="text-footnote text-muted-foreground tabular-nums">{date.format(new Date(d.imported_at))}</span>
          </SettingsRow>
        ))
      )}
    </SettingsSection>
  );
}
