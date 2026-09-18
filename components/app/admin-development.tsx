"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { downloadEnableBankingExport } from "@/lib/admin-api";

export function AdminDevelopment() {
  const [exporting, setExporting] = useState(false);

  async function handleExport() {
    setExporting(true);
    try {
      await downloadEnableBankingExport();
    } catch {
      toast.error("Failed to export bank data");
    } finally {
      setExporting(false);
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
            <CardTitle>Full account export</CardTitle>
            <CardDescription>
              A full export for your own connected accounts - account info,
              full transaction history, and current balances in one file,
              read straight from this app&apos;s database. Each account&apos;s
              data is only as fresh as its own last sync (included in the
              export) - run a sync first if you need the latest.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={exporting}
            >
              {exporting ? (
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
