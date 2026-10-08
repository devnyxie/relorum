"use client";

import { useEffect, useState } from "react";
import { Flag, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  dismissReportedTransaction,
  listReportedTransactions,
  type ReportedTransaction,
} from "@/lib/admin-api";
import { REPORT_REASONS } from "@/lib/bank-api";
import { formatPrice } from "@/lib/domain";

const REASON_LABELS = Object.fromEntries(REPORT_REASONS.map((r) => [r.value, r.label]));

export function AdminReportedTransactions() {
  const [reports, setReports] = useState<ReportedTransaction[] | null>(null);
  const [dismissingId, setDismissingId] = useState<string | null>(null);

  useEffect(() => {
    listReportedTransactions()
      .then(setReports)
      .catch(() => {
        toast.error("Couldn't load reported transactions");
        setReports([]);
      });
  }, []);

  async function handleDismiss(id: string) {
    setDismissingId(id);
    try {
      await dismissReportedTransaction(id);
      setReports((prev) => prev?.filter((r) => r.id !== id) ?? null);
    } catch {
      toast.error("Couldn't dismiss report");
    } finally {
      setDismissingId(null);
    }
  }

  return (
    <main className="relative flex min-w-0 flex-1 flex-col overflow-auto bg-background">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
        <h1 className="text-headline font-medium tracking-tight text-foreground">
          Reported transactions
        </h1>
      </div>

      <div className="mx-auto w-full max-w-3xl flex-1 p-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Flag className="size-4 text-muted-foreground" />
              Flagged for review
            </CardTitle>
            <CardDescription>
              Transactions users flagged from the Expenses page, with what
              they say is wrong and the fix they made, if any.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {reports === null ? (
              <div className="flex items-center gap-2 text-footnote text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                Loading…
              </div>
            ) : reports.length === 0 ? (
              <p className="text-footnote text-muted-foreground">Nothing reported.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {reports.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-border p-3 text-footnote"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-foreground">
                          {r.counterparty_name || r.description || "—"}
                        </span>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-caption2 text-muted-foreground">
                          {REASON_LABELS[r.reason] ?? r.reason}
                        </span>
                      </div>
                      {r.counterparty_name && r.description && (
                        <div className="mt-1 break-words text-faint">{r.description}</div>
                      )}
                      <div className="mt-1 text-muted-foreground">
                        {r.category ?? "Uncategorized"}
                        {r.amount && (
                          <span>
                            {" "}
                            · {formatPrice(parseFloat(r.amount), r.currency ?? "")}
                          </span>
                        )}
                      </div>
                      {(r.suggested_title || r.suggested_category) && (
                        <div className="mt-1 text-foreground">
                          Suggested: {[r.suggested_title, r.suggested_category].filter(Boolean).join(" · ")}
                        </div>
                      )}
                      {r.note && <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">&ldquo;{r.note}&rdquo;</p>}
                      <div className="mt-1 text-faint">
                        Reported by {r.reporter_email} ·{" "}
                        {new Date(r.created_at).toLocaleString()}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDismiss(r.id)}
                      disabled={dismissingId !== null}
                    >
                      {dismissingId === r.id ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <X className="size-3.5" />
                      )}
                      Dismiss
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
