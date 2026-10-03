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
import { formatPrice } from "@/lib/domain";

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
              Transactions users flagged with the report button on the
              Expenses page - one-click flags, no reason attached.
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
                    <div>
                      <div className="font-medium text-foreground">
                        {r.counterparty_name || r.description || "—"}
                      </div>
                      <div className="mt-1 text-muted-foreground">
                        {r.category ?? "Uncategorized"}
                        {r.amount && (
                          <span>
                            {" "}
                            · {formatPrice(parseFloat(r.amount), r.currency ?? undefined)}
                          </span>
                        )}
                      </div>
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
