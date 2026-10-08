"use client";

import { useState } from "react";
import { Download, Loader2, Plus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { downloadEnableBankingExport } from "@/lib/admin-api";
import { MarkdownView } from "./markdown-view";
import { ItemDetailSheet } from "./item-detail-sheet";
import { BacklightVariants } from "./admin-variants/backlight-variants";
import { SkyBacklightVariants } from "./admin-variants/sky-backlight-variants";
import { WildBacklightVariants } from "./admin-variants/wild-backlight-variants";
import { ExpensesPageMockup } from "./admin-variants/expenses-page-mockup";
import { HomePageMockup } from "./admin-variants/home-page-mockup";
import { ItemCardVariants } from "./admin-variants/item-card-variants";
import { StatusLineVariants } from "./admin-variants/status-line-variants";

const PREVIEW_NOTES = `Cancelled the ad-supported tier and moved to Standard after the
password-sharing crackdown - shared with my sister's household, split
$11.50/mo each via Venmo.

> [!NOTE]
> Price bumped from $19.99 to $22.99 in September. Watch for the next
> increase around March.

**Renewal terms**
- Billed monthly on the 1st
- Cancel anytime, no contract
- [Manage plan](https://netflix.com/account)`;

const PREVIEW_HISTORY = [
  { date: "Sep 1, 2026", label: "Renewed", price: "$22.99" },
  { date: "Aug 1, 2026", label: "Renewed", price: "$22.99" },
  { date: "Jul 3, 2026", label: "Price changed", price: "$19.99 → $22.99" },
  { date: "Jul 1, 2026", label: "Renewed", price: "$19.99" },
];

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
        <h1 className="text-headline font-medium tracking-tight text-foreground">Development</h1>
      </div>

      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-6 pb-24">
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

        <ItemCardVariants />
        <StatusLineVariants />
        <ExpensesPageMockup />
        <HomePageMockup />
        <BacklightVariants />
        <WildBacklightVariants />
        <SkyBacklightVariants />
        <DrawerPreview />
      </div>
    </main>
  );
}

// Same placeholder content (shaped like item-detail-body.tsx's real
// layout) shown in both previews below, so the two drawer implementations
// are compared on identical content rather than each getting its own
// slightly-different mockup.
function PreviewItemContent({ onClose }: { onClose: () => void }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-6 py-10">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 flex-col items-start gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-card text-2xl">
              🎬
            </div>
            <span className="text-4xl font-semibold tracking-tight text-foreground">Netflix</span>
          </div>
          <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="flex flex-col divide-y divide-border/60">
          {[
            { label: "Category", value: "Digital" },
            { label: "Type", value: "Subscription" },
            { label: "Price", value: "$22.99" },
            { label: "Predicted", value: "Oct 1, 2026" },
            { label: "Bank", value: "Netflix.com · $22.99 (2 charges)" },
          ].map((row) => (
            <div key={row.label} className="flex items-start gap-4 py-3 text-xs">
              <span className="w-28 shrink-0 pt-0.5 text-muted-foreground">{row.label}</span>
              <div className="min-w-0 flex-1 text-foreground">{row.value}</div>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm">
            <RefreshCw className="h-3.5 w-3.5" />
            Renewed - next Oct 1
          </Button>
          <Button variant="outline" size="sm">
            <Plus className="h-3.5 w-3.5" />
            Add backup
          </Button>
        </div>

        <MarkdownView content={PREVIEW_NOTES} />

        <div className="border-t border-border pt-8">
          <h2 className="mb-3 text-subhead font-semibold tracking-tight text-foreground">History</h2>
          <ul className="flex flex-col divide-y divide-border/60">
            {PREVIEW_HISTORY.map((event) => (
              <li key={event.date + event.label} className="flex items-center justify-between gap-3 py-3">
                <div className="flex flex-col">
                  <span className="text-footnote text-foreground">{event.label}</span>
                  <span className="text-caption2 text-muted-foreground">{event.date}</span>
                </div>
                <span className="text-caption tabular-nums text-muted-foreground">{event.price}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

// Live preview of the real item detail sheet (item-detail-sheet.tsx) used
// in production - one Base UI Drawer that picks a floating right-side
// panel or a bottom sheet with a swipe handle by width on its own, so
// there's nothing to force here; resize the window to see it switch. This
// page has no AppStateProvider (see app/admin/layout.tsx), so the content
// inside is placeholder markup rather than a real wired-up item.
function DrawerPreview() {
  const [open, setOpen] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Item detail sheet (production)</CardTitle>
        <CardDescription>
          Right-side panel at desktop width, bottom sheet with a swipe
          handle below it - same Base UI Drawer either way.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          Open drawer
        </Button>
      </CardContent>

      <ItemDetailSheet open={open} onOpenChange={setOpen} title="Netflix">
        <PreviewItemContent onClose={() => setOpen(false)} />
      </ItemDetailSheet>
    </Card>
  );
}
