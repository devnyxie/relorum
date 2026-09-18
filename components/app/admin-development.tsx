"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { downloadEnableBankingExport } from "@/lib/admin-api";
import { resolveIconByKey } from "@/lib/icon-map";
import { BRAND_ICON_DATA } from "@/lib/brand-icons-data";
import { BrandIcon } from "./brand-icon";

// Renders a brand exactly the way ItemIcon/IconPickerGrid do today: the
// @icons-pack/react-simple-icons component, colored via color="default",
// on a chip whose background flips based on the hand-set `lowContrast`
// flag in lib/icon-map.ts. Exists only for this side-by-side comparison -
// see BrandIcon (lib/brand-icons-data.ts) for the vendored replacement.
function OldBrandIcon({ iconKey }: { iconKey: string }) {
  const resolved = resolveIconByKey(iconKey);
  if (!resolved || resolved.kind !== "brand") return null;
  const lowContrast = resolved.lowContrast;
  return (
    <span
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
      style={{ backgroundColor: lowContrast ? "var(--foreground)" : "var(--card)" }}
    >
      <resolved.Icon color="default" size={16} />
    </span>
  );
}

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

      <div className="mx-auto w-full max-w-5xl flex-1 p-6 pt-0">
        <Card>
          <CardHeader>
            <CardTitle>Brand icon comparison — old vs. vendored</CardTitle>
            <CardDescription>
              Left: current rendering (@icons-pack/react-simple-icons, hand-set{" "}
              <code>lowContrast</code> flag in lib/icon-map.ts). Right: vendored
              from the <code>simple-icons</code> data package directly (lib/
              brand-icons-data.ts), with <code>lowContrast</code> computed from
              the real hex against <code>--card</code>. Rows with a mismatched
              chip background are flagged — those are brands the old hand-set
              flag got wrong.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {BRAND_ICON_DATA.map((entry) => {
                const old = resolveIconByKey(entry.key);
                const oldLowContrast = old?.kind === "brand" ? !!old.lowContrast : false;
                const mismatch = oldLowContrast !== entry.lowContrast;
                return (
                  <div
                    key={entry.key}
                    className={
                      "flex items-center gap-3 rounded-md border px-2 py-1.5 text-[12px] " +
                      (mismatch ? "border-destructive/50 bg-destructive/5" : "border-transparent")
                    }
                  >
                    <OldBrandIcon iconKey={entry.key} />
                    <BrandIcon entry={entry} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-foreground">{entry.title}</div>
                      <div className="truncate text-[10px] text-muted-foreground">
                        {entry.hex}
                        {mismatch && " · was misflagged"}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
