"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getFxStatus, type FxSourceStatus, type FxStatus } from "@/lib/admin-api";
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

export function AdminExchangeRates() {
  const [status, setStatus] = useState<FxStatus | null>(null);

  useEffect(() => {
    getFxStatus()
      .then(setStatus)
      .catch(() => toast.error("Couldn't load exchange rate status"));
  }, []);

  if (!status) {
    return (
      <div className="flex items-center gap-2 p-6 text-footnote text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        Loading…
      </div>
    );
  }
  const { coverage } = status;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <Card>
        <CardHeader>
          <CardTitle>Coverage</CardTitle>
          <CardDescription>One reference rate per currency per day, synced at 12:30, 16:30 and 18:00 Warsaw time. Conversions read these live.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-footnote">
          <p className="text-foreground">
            {coverage.firstDay && coverage.lastDay
              ? `${shortDate(coverage.firstDay)} – ${shortDate(coverage.lastDay)} · ${coverage.currencies} currencies`
              : "No rates yet - the first sync runs when the API starts."}
          </p>
          <p className={coverage.missingSelectable.length ? "text-destructive" : "text-muted-foreground"}>
            {coverage.missingSelectable.length
              ? `No rate today for display currencies: ${coverage.missingSelectable.join(", ")}`
              : "Every primary currency converts today."}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sources</CardTitle>
          <CardDescription>Best first: each currency on each day uses the first source with a fresh rate.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col divide-y divide-border">
          {status.sources.map((s) => {
            const h = health(s);
            return (
              <div key={s.id} className="flex items-start justify-between gap-4 py-3 text-footnote first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <div className="font-medium text-foreground">{s.name}</div>
                  <div className="text-caption text-muted-foreground">
                    {s.lastDate ? `Latest ${shortDate(s.lastDate)}` : "Nothing fetched"}
                    {s.firstDate && ` · since ${shortDate(s.firstDate)}`} · {s.observations.toLocaleString()} rates
                    {s.maxStalenessDays !== null && ` · answers up to ${s.maxStalenessDays} days`}
                  </div>
                  {h.tone === "bad" && s.lastError && <div className="mt-1 break-words text-caption text-destructive">{s.lastError}</div>}
                </div>
                <span className={cn("shrink-0", toneClass[h.tone])}>{h.label}</span>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
