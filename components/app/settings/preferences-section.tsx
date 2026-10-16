"use client";

import { useEffect, useMemo, useState } from "react";
import { Tag } from "lucide-react";
import { toast } from "sonner";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { updateCategorizationOptIn } from "@/lib/auth-api";
import { RegionalSettings } from "@/components/app/regional-settings";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function PreferencesSection() {
  const { user, refresh } = useAuth();
  const { bankConnections } = useAppState();

  const [categorizationOptIn, setCategorizationOptIn] = useState(true);
  const [savingCategorizationOptIn, setSavingCategorizationOptIn] = useState(false);
  const categorizationCheckboxDisabled = savingCategorizationOptIn || !user;

  useEffect(() => {
    if (!user) return;
    setCategorizationOptIn(user.share_categorization_corrections);
  }, [user]);

  async function handleCategorizationOptInChange(checked: boolean) {
    const previous = categorizationOptIn;
    setCategorizationOptIn(checked);
    setSavingCategorizationOptIn(true);
    try {
      await updateCategorizationOptIn(checked);
      await refresh();
    } catch {
      toast.error("Couldn't update this setting");
      setCategorizationOptIn(previous);
    } finally {
      setSavingCategorizationOptIn(false);
    }
  }

  // The server rejects a currency other than the bank's (no FX conversion
  // exists), so the select is locked to it while the accounts agree.
  const bankCurrencies = useMemo(
    () => Array.from(new Set(bankConnections.flatMap((c) => c.accounts.map((a) => a.currency)))),
    [bankConnections],
  );
  const lockedCurrency = bankCurrencies.length === 1 ? bankCurrencies[0] : null;

  return (
    <>
      <RegionalSettings user={user} lockedCurrency={lockedCurrency} refresh={refresh} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Tag className="size-4 text-muted-foreground" />
            Help improve categorization
          </CardTitle>
          <CardDescription>
            Shares the merchant name and category you pick when you manually correct a transaction on the
            Expenses page — never amounts — to help improve auto-categorization.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <label className="flex items-center gap-2 text-footnote text-foreground">
            <input
              type="checkbox"
              checked={categorizationOptIn}
              disabled={categorizationCheckboxDisabled}
              onChange={(e) => handleCategorizationOptInChange(e.target.checked)}
              className="size-4 rounded border-border accent-accent disabled:opacity-60"
              // Firefox restores a form control's disabled/focus DOM state
              // across a refresh, racing ahead of the fresh SSR markup.
              suppressHydrationWarning
            />
            Share my category corrections
          </label>
        </CardContent>
      </Card>
    </>
  );
}
