"use client";

import { useEffect, useState } from "react";
import { Loader2, Sparkles, Tags } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getCorrectionSuggestions,
  listMerchantCategories,
  type CorrectionSuggestion,
  type MerchantCategory,
} from "@/lib/admin-api";

// The seed data (server/merchant_categories_seed.go) only ever uses these
// three priority values - shown here just to label the raw number
// meaningfully. Match order is priority DESC, then longest pattern first
// (see categorize.go's loadMerchantPatterns).
const PRIORITY_LABELS: Record<number, string> = {
  0: "Generic keyword",
  5: "Specific merchant",
  10: "Override / exception",
};

// Read-only: merchant categorization rules are defined in
// server/merchant_categories_seed.go and changed via pull request, not
// from this panel - see that file's own comment for why. This page just
// shows what's currently live, plus what repeated manual corrections
// suggest adding next.
export function AdminMerchantCategories() {
  const [categories, setCategories] = useState<MerchantCategory[] | null>(null);
  const [suggestions, setSuggestions] = useState<CorrectionSuggestion[] | null>(null);

  useEffect(() => {
    listMerchantCategories()
      .then(setCategories)
      .catch(() => {
        toast.error("Couldn't load merchant categories");
        setCategories([]);
      });
    getCorrectionSuggestions()
      .then(setSuggestions)
      .catch(() => setSuggestions([]));
  }, []);

  return (
    <main className="relative flex min-w-0 flex-1 flex-col overflow-auto bg-background">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
        <h1 className="text-headline font-medium tracking-tight text-foreground">
          Merchant categories
        </h1>
      </div>

      <div className="mx-auto w-full max-w-3xl flex-1 p-6">
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="size-4 text-muted-foreground" />
              Suggested from corrections
            </CardTitle>
            <CardDescription>
              Merchants people have manually re-categorized more than once -
              worth adding to server/merchant_categories_seed.go in the next
              pull request.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {suggestions === null ? (
              <div className="flex items-center gap-2 text-footnote text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                Loading…
              </div>
            ) : suggestions.length === 0 ? (
              <p className="text-footnote text-muted-foreground">
                Nothing pending - every repeated correction already has a rule.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {suggestions.map((s) => (
                  <div
                    key={`${s.counterparty_name}::${s.category}`}
                    className="rounded-lg border border-border p-3 text-footnote"
                  >
                    <div className="font-medium text-foreground">
                      {s.counterparty_name} → {s.category}
                    </div>
                    <div className="mt-0.5 text-muted-foreground">
                      Corrected {s.count} time{s.count === 1 ? "" : "s"} · pattern would be
                      &quot;{s.suggested_pattern}&quot;
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Tags className="size-4 text-muted-foreground" />
              Rules
            </CardTitle>
            <CardDescription>
              Defined in server/merchant_categories_seed.go - add or change
              a rule with a pull request, not from here.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {categories === null ? (
              <div className="flex items-center gap-2 text-footnote text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                Loading…
              </div>
            ) : categories.length === 0 ? (
              <p className="text-footnote text-muted-foreground">No rules yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-footnote">
                  <tbody>
                    {categories.map((mc) => (
                      <tr key={mc.pattern} className="last:[&_td]:border-b-0">
                        <td className="border-b border-border/50 py-1.5 pr-3 font-medium text-foreground">
                          {mc.pattern}
                        </td>
                        <td className="border-b border-border/50 py-1.5 pr-3 text-muted-foreground">
                          {mc.category}
                        </td>
                        <td className="border-b border-border/50 py-1.5 pr-3 text-muted-foreground">
                          {mc.clean_name ?? "—"}
                        </td>
                        <td className="border-b border-border/50 py-1.5 pr-3 text-muted-foreground">
                          {PRIORITY_LABELS[mc.priority] ?? mc.priority}
                        </td>
                        <td className="border-b border-border/50 py-1.5 text-muted-foreground">
                          {mc.credit_debit === "DBIT"
                            ? "Expense"
                            : mc.credit_debit === "CRDT"
                              ? "Income"
                              : "Any"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
