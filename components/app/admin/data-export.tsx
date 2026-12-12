"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { downloadEnableBankingExport } from "@/lib/admin-api";

export function AdminDataExport() {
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
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-6 pb-24">
      <Card>
        <CardHeader>
          <CardTitle>Full account export</CardTitle>
          <CardDescription>
            A full export for your own connected accounts - account info, full transaction history, and current
            balances in one file, read straight from this app&apos;s database. Each account&apos;s data is only as
            fresh as its own last sync (included in the export) - run a sync first if you need the latest.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handleExport} disabled={exporting}>
            {exporting ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
            Export JSON
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
