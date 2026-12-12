"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { downloadBankExport } from "@/lib/bank-api";
import { useAppState } from "@/lib/app-state";
import { Button } from "@/components/ui/button";
import { SettingsRow, SettingsSection } from "./settings-list";

export function DataSection() {
  const { bankConnections } = useAppState();
  const [exporting, setExporting] = useState(false);

  async function exportBank() {
    setExporting(true);
    try {
      await downloadBankExport();
    } catch {
      toast.error("Couldn't export your bank data");
    } finally {
      setExporting(false);
    }
  }

  return (
    <SettingsSection
      title="Export"
      footer="Everything on this instance, every account included, is in its database: whoever runs it backs that up."
    >
      <SettingsRow
        label="Bank data"
        description={
          bankConnections.length
            ? "Your connected accounts, their full transaction history and balances, as JSON. As fresh as each bank's last sync."
            : "Connect a bank first: this exports what it syncs."
        }
      >
        <Button variant="outline" size="sm" onClick={exportBank} disabled={exporting || !bankConnections.length}>
          {exporting ? <Loader2 className="animate-spin" /> : <Download />}
          Export
        </Button>
      </SettingsRow>
    </SettingsSection>
  );
}
