"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SettingsLoading, SettingsRow, SettingsSection } from "@/components/app/settings/settings-list";
import { getFxStatus, type FxSourceStatus, type FxStatus } from "@/lib/instance-api";
import { fromISO, shortDate } from "@/lib/domain";
import { cn } from "@/lib/utils";

const DAY = 86_400_000;

// A source is failing when its last error is newer than its last success,
// and stale once its newest rate is older than it may answer for.
function health(s: FxSourceStatus): { label: string; tone: "ok" | "warn" | "bad" } {
  if (s.id === "fixed") return { label: "Fixed", tone: "ok" };
  if (s.lastErrorAt && (!s.lastSuccessAt || s.lastErrorAt > s.lastSuccessAt)) return { label: "Failing", tone: "bad" };
  if (!s.lastDate) return { label: "No data", tone: "bad" };
  const age = Math.floor((Date.now() - fromISO(s.lastDate).getTime()) / DAY);
  if (s.maxStalenessDays !== null && age > s.maxStalenessDays) return { label: `Stale, ${age} days`, tone: "bad" };
  return { label: "Healthy", tone: "ok" };
}

const toneClass = { ok: "text-muted-foreground", warn: "text-foreground", bad: "text-destructive" };

export function ExchangeRatesSection() {
  const [status, setStatus] = useState<FxStatus | null>(null);

  useEffect(() => {
    getFxStatus()
      .then(setStatus)
      .catch(() => toast.error("Couldn't load exchange rate status"));
  }, []);

  const coverage = status?.coverage;
  return (
    <SettingsSection
      title="Exchange rates"
      description="One reference rate per currency per day, fetched three times a day. Each currency uses the first source with a fresh rate."
      footer={
        coverage &&
        (coverage.firstDay && coverage.lastDay
          ? `${shortDate(coverage.firstDay)} – ${shortDate(coverage.lastDay)} · ${coverage.currencies} currencies.`
          : "No rates yet - the first fetch runs when the API starts.")
      }
    >
      {!status ? (
        <SettingsLoading />
      ) : (
        <>
          {coverage!.missingSelectable.length > 0 && (
            <p className="text-footnote text-destructive">
              No rate today for {coverage!.missingSelectable.join(", ")}.
            </p>
          )}
          {status.sources.map((s) => {
            const h = health(s);
            return (
              <SettingsRow
                key={s.id}
                label={s.name}
                description={
                  <>
                    {s.lastDate ? `Latest ${shortDate(s.lastDate)}` : "Nothing fetched"} · {s.observations.toLocaleString()} rates
                    {h.tone === "bad" && s.lastError && <span className="mt-1 block break-words text-destructive">{s.lastError}</span>}
                  </>
                }
              >
                <span className={cn("text-footnote", toneClass[h.tone])}>{h.label}</span>
              </SettingsRow>
            );
          })}
        </>
      )}
    </SettingsSection>
  );
}
