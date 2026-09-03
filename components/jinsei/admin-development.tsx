"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { downloadDebugResponse, downloadEnableBankingExport, type DebugResponseKind } from "@/lib/admin-api";

type DownloadKind = DebugResponseKind | "export";

// Relocated from Settings' old "Development" card - bank_debug_responses
// is a global singleton per kind, not per-user (see 00004_bank_debug.sql),
// so it never really belonged inside an individual user's Settings page.
export function AdminDevelopment() {
  const [downloadingKind, setDownloadingKind] = useState<DownloadKind | null>(null);

  async function handleDownload(kind: DebugResponseKind) {
    setDownloadingKind(kind);
    try {
      await downloadDebugResponse(kind);
    } catch {
      toast.error(`No captured ${kind} response yet`);
    } finally {
      setDownloadingKind(null);
    }
  }

  async function handleExport() {
    setDownloadingKind("export");
    try {
      await downloadEnableBankingExport();
    } catch {
      toast.error("Failed to export bank data");
    } finally {
      setDownloadingKind(null);
    }
  }

  return (
    <main className="relative flex min-w-0 flex-1 flex-col overflow-auto bg-background">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
        <h1 className="text-[18px] font-medium tracking-tight text-foreground">Development</h1>
      </div>

      <div className="mx-auto w-full max-w-2xl flex-1 p-6">
        <Card>
          <CardHeader>
            <CardTitle>Debug captures</CardTitle>
            <CardDescription>
              The bank&apos;s raw wire format from the last sync, for
              debugging the Enable Banking integration itself - not any
              particular user&apos;s data.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleDownload("session")}
              disabled={downloadingKind !== null}
            >
              {downloadingKind === "session" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Download className="size-3.5" />
              )}
              Session JSON
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleDownload("transactions")}
              disabled={downloadingKind !== null}
            >
              {downloadingKind === "transactions" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Download className="size-3.5" />
              )}
              Transactions JSON
            </Button>
          </CardContent>
        </Card>

        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Full account export</CardTitle>
            <CardDescription>
              A fresh, on-demand pull for your own connected accounts -
              account info, full transaction history, and current balances
              in one file, in the shape Enable Banking&apos;s own reference
              export tooling produces. Unlike the debug captures above, this
              ignores the last sync&apos;s watermark and calls Enable
              Banking directly.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={downloadingKind !== null}
            >
              {downloadingKind === "export" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Download className="size-3.5" />
              )}
              Export JSON
            </Button>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
