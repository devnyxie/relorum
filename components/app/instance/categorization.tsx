"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  dismissReportedTransaction,
  getCorrectionSuggestions,
  listReportedTransactions,
  type CorrectionSuggestion,
  type ReportedTransaction,
} from "@/lib/instance-api";
import { REPORT_REASONS } from "@/lib/bank-api";
import { formatPrice } from "@/lib/domain";
import { ISSUES_URL } from "@/lib/links";
import { Button } from "@/components/ui/button";
import { SettingsLoading, SettingsRow, SettingsSection } from "@/components/app/settings/settings-list";

const REASON_LABELS = Object.fromEntries(REPORT_REASONS.map((r) => [r.value, r.label]));

// Merchant rules ship with Relorum (server/merchants/seed.go). What people
// here correct or flag is what the rules miss: worth sending upstream.
export function InstanceCategorization() {
  const [suggestions, setSuggestions] = useState<CorrectionSuggestion[] | null>(null);
  const [reports, setReports] = useState<ReportedTransaction[] | null>(null);
  const [dismissing, setDismissing] = useState<string | null>(null);

  useEffect(() => {
    getCorrectionSuggestions()
      .then(setSuggestions)
      .catch(() => setSuggestions([]));
    listReportedTransactions()
      .then(setReports)
      .catch(() => {
        toast.error("Couldn't load flagged transactions");
        setReports([]);
      });
  }, []);

  async function dismiss(id: string) {
    setDismissing(id);
    try {
      await dismissReportedTransaction(id);
      setReports((prev) => prev?.filter((r) => r.id !== id) ?? null);
    } catch {
      toast.error("Couldn't dismiss it");
    } finally {
      setDismissing(null);
    }
  }

  const upstream = (
    <>
      Missing rules can be{" "}
      <a href={ISSUES_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline underline-offset-2 hover:text-foreground">
        suggested on GitHub
        <ExternalLink className="size-3" aria-hidden />
      </a>{" "}
      so every Relorum recognizes them.
    </>
  );

  return (
    <div className="flex flex-col gap-8">
      <SettingsSection
        title="Repeated corrections"
        description="Merchants people here re-categorized more than once, from those who share their corrections (Preferences)."
        footer={upstream}
      >
        {suggestions === null ? (
          <SettingsLoading />
        ) : suggestions.length === 0 ? (
          <p className="text-footnote text-muted-foreground">Nothing yet: every repeated correction is already covered.</p>
        ) : (
          suggestions.map((s) => (
            <SettingsRow
              key={`${s.counterparty_name}::${s.category}`}
              label={`${s.counterparty_name} → ${s.category}`}
              description={`Corrected ${s.count} time${s.count === 1 ? "" : "s"} · rule would match “${s.suggested_pattern}”`}
            />
          ))
        )}
      </SettingsSection>

      <SettingsSection title="Flagged transactions" description="Transactions people flagged from Expenses, with what they say is wrong.">
        {reports === null ? (
          <SettingsLoading />
        ) : reports.length === 0 ? (
          <p className="text-footnote text-muted-foreground">Nothing flagged.</p>
        ) : (
          reports.map((r) => (
            <SettingsRow
              key={r.id}
              label={`${r.counterparty_name || r.description || "—"} · ${REASON_LABELS[r.reason] ?? r.reason}`}
              description={
                <>
                  {r.category ?? "Uncategorized"}
                  {r.amount && ` · ${formatPrice(parseFloat(r.amount), r.currency ?? "")}`}
                  {(r.suggested_title || r.suggested_category) &&
                    ` · suggested ${[r.suggested_title, r.suggested_category].filter(Boolean).join(", ")}`}
                  {r.note && <span className="mt-1 block whitespace-pre-wrap break-words">“{r.note}”</span>}
                  <span className="mt-1 block text-faint">
                    {r.reporter_email} · {new Date(r.created_at).toLocaleDateString()}
                  </span>
                </>
              }
            >
              <Button variant="ghost" size="sm" onClick={() => dismiss(r.id)} disabled={dismissing !== null}>
                {dismissing === r.id && <Loader2 className="animate-spin" />}
                Dismiss
              </Button>
            </SettingsRow>
          ))
        )}
      </SettingsSection>
    </div>
  );
}
